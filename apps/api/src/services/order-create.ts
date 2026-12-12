import {
	LIMITS,
	addDaysIsoDate,
	todayWib,
	type CreateOrderInput,
	type CreateOrderResultDto,
	type PaymentInstructionDto
} from '@koperasi/shared';
import { convertToDynamic, parseQris, renderQrSvg } from '@koperasi/qris';
import type { Bindings } from '../types';
import { generateLookupToken, generateOrderId, generateVerificationToken } from '../lib/ids';
import { addMinutesSql, nowSql, sqlToIso } from '../lib/time';
import { createLogger, type Logger } from '../lib/logger';
import type { ApiErrorCode, ApiStatus } from '../lib/http';
import type { TelegramNotifier } from '../lib/telegram';
import { notifyOrderCreated } from '../lib/telegram';
import {
	getOrderById,
	getOrderItems,
	getUsedActiveTotals,
	insertOrderItemsStmt,
	insertOrderStmt
} from '../db/orders';
import { getProductsByCodes } from '../db/products';
import { getSettings } from '../db/settings';
import { reserveStockStmt, sweepExpiredReservations } from '../db/reservations';
import { buildStudentOrder } from './orders';
import { computeSubtotal, isBelowMinimumOrder } from './pricing';
import { allocateUniqueCode, isRetryableOrderInsertCollision } from './unique-amount';

const MAX_UNIQUE_CODE_ATTEMPTS = 10;

export type ServiceFailure = {
	ok: false;
	status: ApiStatus;
	code: ApiErrorCode;
	message: string;
	fieldErrors?: Record<string, string>;
};

export type CreateOrderOutcome = { ok: true; data: CreateOrderResultDto } | ServiceFailure;

type CreateOrderParams = {
	db: D1Database;
	env: Bindings;
	input: CreateOrderInput;
	notify: TelegramNotifier;
	now?: Date;
};

function validationFailure(message: string, fieldErrors?: Record<string, string>): ServiceFailure {
	return { ok: false, status: 422, code: 'VALIDATION_ERROR', message, fieldErrors };
}

export async function createOrder(params: CreateOrderParams): Promise<CreateOrderOutcome> {
	const { db, env, input, notify } = params;
	const logger: Logger = createLogger(env);
	const now = params.now ?? new Date();
	const nowText = nowSql(now);

	const settings = await getSettings(db);
	if (!settings) {
		logger.error('app_settings baris id=1 tidak ditemukan');
		return {
			ok: false,
			status: 500,
			code: 'INTERNAL_ERROR',
			message: 'Konfigurasi toko tidak ditemukan.'
		};
	}
	if (Number(settings.store_open) !== 1) {
		return {
			ok: false,
			status: 403,
			code: 'STORE_CLOSED',
			message: 'Toko sedang tutup. Silakan coba lagi nanti.'
		};
	}

	const today = todayWib(now);
	const maxPickupDate = addDaysIsoDate(today, LIMITS.PICKUP_MAX_DAYS_AHEAD);
	const { pickup_date: pickupDate } = input.customer;
	if (pickupDate < today || pickupDate > maxPickupDate) {
		return validationFailure(`Tanggal pengambilan harus antara ${today} dan ${maxPickupDate}.`, {
			'customer.pickup_date': 'Tanggal pengambilan di luar rentang yang diizinkan'
		});
	}

	// Lazy sweep: stok dari reservasi kedaluwarsa langsung kembali sebelum dihitung.
	await sweepExpiredReservations(db, nowText);

	const products = await getProductsByCodes(
		db,
		input.items.map((item) => item.code)
	);
	const productByCode = new Map(products.map((product) => [product.code, product]));
	const missing = input.items.filter((item) => !productByCode.has(item.code)).map((item) => item.code);
	if (missing.length > 0) {
		return validationFailure('Sebagian produk tidak ditemukan atau sudah dihapus.', {
			items: `Produk tidak ditemukan: ${missing.join(', ')}`
		});
	}

	const lines = input.items.map((item) => {
		const product = productByCode.get(item.code);
		if (!product) throw new Error('Produk hilang setelah validasi');
		return {
			productId: product.id,
			code: product.code,
			name: product.name,
			price: Number(product.price),
			quantity: item.quantity
		};
	});
	const subtotal = computeSubtotal(
		lines.map((line) => ({ code: line.code, unitPrice: line.price, quantity: line.quantity }))
	);
	if (isBelowMinimumOrder(subtotal)) {
		return {
			ok: false,
			status: 400,
			code: 'VALIDATION_ERROR',
			message: `Total belanja minimal Rp${LIMITS.MIN_ORDER_TOTAL.toLocaleString('id-ID')} (sebelum kode unik).`
		};
	}

	const qrisPayload = String(settings.qris_payload ?? '').trim();
	if (!qrisPayload) {
		return {
			ok: false,
			status: 503,
			code: 'PAYMENT_NOT_CONFIGURED',
			message: 'QRIS toko belum dikonfigurasi. Hubungi admin koperasi.'
		};
	}
	let parsedMerchantName: string | null;
	try {
		parsedMerchantName = parseQris(qrisPayload).merchantName || null;
	} catch (error) {
		logger.error('QRIS tersimpan tidak dapat dibaca', {
			error: error instanceof Error ? error.message : String(error)
		});
		return {
			ok: false,
			status: 503,
			code: 'PAYMENT_NOT_CONFIGURED',
			message: 'QRIS toko belum dikonfigurasi dengan benar. Hubungi admin koperasi.'
		};
	}
	const merchantName = settings.qris_merchant_name?.trim() || parsedMerchantName;
	const lookupToken = generateLookupToken();
	const verificationToken = generateVerificationToken();

	for (let attempt = 0; attempt < MAX_UNIQUE_CODE_ATTEMPTS; attempt += 1) {
		const usedTotals = await getUsedActiveTotals(
			db,
			subtotal + LIMITS.UNIQUE_CODE_MIN,
			subtotal + LIMITS.UNIQUE_CODE_MAX
		);
		const uniqueCode = allocateUniqueCode(subtotal, usedTotals);
		if (uniqueCode === null) {
			return {
				ok: false,
				status: 409,
				code: 'CONFLICT',
				message: 'Nominal unik untuk total ini sedang habis. Silakan coba beberapa saat lagi.'
			};
		}
		const totalAmount = subtotal + uniqueCode;
		const orderId = generateOrderId(now);
		const expiresAt = addMinutesSql(now, LIMITS.ORDER_TTL_MINUTES);

		let qrisString: string;
		let qrSvg: string;
		try {
			qrisString = convertToDynamic(qrisPayload, totalAmount);
			qrSvg = renderQrSvg(qrisString, { cellSize: 4, margin: 3 });
		} catch (error) {
			logger.error('QRIS tersimpan tidak dapat dikonversi', {
				error: error instanceof Error ? error.message : String(error)
			});
			return {
				ok: false,
				status: 503,
				code: 'PAYMENT_NOT_CONFIGURED',
				message: 'QRIS toko belum dikonfigurasi dengan benar. Hubungi admin koperasi.'
			};
		}

		const statements: D1PreparedStatement[] = [
			insertOrderStmt(db, {
				id: orderId,
				lookupToken,
				verificationToken,
				customerName: input.customer.name,
				customerClass: input.customer.class,
				waNumber: input.customer.wa_number,
				pickupDate,
				pickupSlot: input.customer.pickup_slot,
				subtotal,
				uniqueCode,
				totalAmount,
				qrisPayload: qrisString,
				expiresAt,
				nowSql: nowText
			}),
			...lines.map((line) =>
				reserveStockStmt(
					db,
					{
						orderId,
						productId: line.productId,
						productCode: line.code,
						quantity: line.quantity,
						expiresAt
					},
					nowText
				)
			),
			insertOrderItemsStmt(db, orderId, lines)
		];

		let results: D1Result<unknown>[];
		try {
			results = await db.batch(statements);
		} catch (error) {
			if (isRetryableOrderInsertCollision(error)) {
				logger.warn('Bentrok nominal unik, mencoba kode lain', { attempt: attempt + 1 });
				continue;
			}
			throw error;
		}

		const failedItems: string[] = [];
		lines.forEach((line, index) => {
			const result = results[index + 1];
			if (Number(result?.meta.changes ?? 0) !== 1) failedItems.push(line.code);
		});

		if (failedItems.length > 0) {
			try {
				await db.prepare('DELETE FROM orders WHERE id = ?').bind(orderId).run();
			} catch (error) {
				// Pesanan + reservasi parsial akan kedaluwarsa sendiri lewat cron bila gagal dihapus.
				logger.error('Gagal membatalkan pesanan setelah reservasi gagal', {
					orderId,
					error: error instanceof Error ? error.message : String(error)
				});
			}
			logger.warn('Reservasi stok gagal, pesanan dibatalkan', { orderId, failedItems });
			return {
				ok: false,
				status: 409,
				code: 'STOCK_INSUFFICIENT',
				message: `Stok tidak mencukupi untuk: ${failedItems.join(', ')}. Kurangi jumlah atau pilih produk lain.`,
				fieldErrors: { items: `Stok tidak mencukupi untuk: ${failedItems.join(', ')}` }
			};
		}

		const order = await getOrderById(db, orderId);
		const items = await getOrderItems(db, orderId);
		if (!order) throw new Error('Pesanan gagal dibaca setelah dibuat');

		const payment: PaymentInstructionDto = {
			qris_string: qrisString,
			qr_svg: qrSvg,
			merchant_name: merchantName,
			amount: totalAmount,
			unique_code: uniqueCode,
			expires_at: sqlToIso(expiresAt) ?? now.toISOString()
		};
		const orderDto = buildStudentOrder(order, items, [], now, payment);
		notifyOrderCreated(notify, {
			id: order.id,
			customerName: order.customer_name,
			customerClass: order.customer_class,
			waNumber: order.wa_number,
			pickupDate: order.pickup_date,
			pickupSlotLabel: orderDto.pickup_slot_label,
			items: items.map((item) => ({
				name: item.product_name,
				quantity: Number(item.quantity),
				lineTotal: Number(item.line_total)
			})),
			subtotal: Number(order.subtotal),
			uniqueCode: Number(order.unique_code),
			totalAmount: Number(order.total_amount),
			createdAtIso: sqlToIso(order.created_at) ?? new Date().toISOString()
		});

		return { ok: true, data: { order: orderDto, payment } };
	}

	return {
		ok: false,
		status: 409,
		code: 'CONFLICT',
		message: 'Gagal mengalokasikan nominal unik. Silakan coba lagi.'
	};
}
