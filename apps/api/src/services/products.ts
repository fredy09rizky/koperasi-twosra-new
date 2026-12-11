import { LIMITS, type ProductDto, type ProductInput } from '@koperasi/shared';
import { nowSql, sqlToIso } from '../lib/time';
import {
	countActiveReservations,
	createProduct,
	deleteProductGuarded,
	getProductById,
	isDuplicateProductCodeError,
	listAdminProducts,
	listPublicProducts,
	updateProductGuarded,
	type ProductWithReservedRow
} from '../db/products';
import { buildProductObjectKey, publicUrlForKey, validateImageUpload } from './images';
import { failure, type ServiceResult } from './result';

function toProductDto(row: ProductWithReservedRow): ProductDto {
	return {
		id: Number(row.id),
		code: row.code,
		name: row.name,
		price: Number(row.price),
		category: row.category,
		image_url: row.image_url,
		stock: Number(row.stock),
		available_stock: Math.max(0, Number(row.stock) - Number(row.reserved_qty)),
		created_at: sqlToIso(row.created_at) ?? row.created_at
	};
}

export async function getPublicProducts(db: D1Database, now: Date = new Date()): Promise<ProductDto[]> {
	const rows = await listPublicProducts(db, nowSql(now));
	return rows.map(toProductDto);
}

export async function getAdminProducts(db: D1Database, now: Date = new Date()): Promise<ProductDto[]> {
	const rows = await listAdminProducts(db, nowSql(now));
	return rows.map(toProductDto);
}

export async function createProductService(
	db: D1Database,
	input: ProductInput,
	now: Date = new Date()
): Promise<ServiceResult<ProductDto>> {
	try {
		const id = await createProduct(db, input, nowSql(now));
		const row = await getProductById(db, id);
		if (!row) throw new Error('Produk gagal dibaca setelah dibuat');
		return { ok: true, data: toProductDto({ ...row, reserved_qty: 0 }) };
	} catch (error) {
		if (isDuplicateProductCodeError(error)) {
			return failure(409, 'CONFLICT', 'Kode produk sudah dipakai.', {
				code: 'Kode produk sudah dipakai'
			});
		}
		throw error;
	}
}

const IMMUTABLE_LABELS: Record<'code' | 'name' | 'category' | 'price', string> = {
	code: 'kode',
	name: 'nama',
	category: 'kategori',
	price: 'harga'
};

export async function updateProductService(
	db: D1Database,
	id: number,
	input: ProductInput,
	now: Date = new Date()
): Promise<ServiceResult<ProductDto>> {
	const nowText = nowSql(now);
	const existing = await getProductById(db, id);
	if (!existing) return failure(404, 'NOT_FOUND', 'Produk tidak ditemukan.');

	const activeReserved = await countActiveReservations(db, existing.code, nowText);
	if (activeReserved > 0) {
		const changed = (Object.keys(IMMUTABLE_LABELS) as (keyof typeof IMMUTABLE_LABELS)[]).filter(
			(field) => existing[field] !== input[field]
		);
		if (changed.length > 0) {
			return failure(
				409,
				'CONFLICT',
				'Produk sedang dipesan siswa aktif; kode/nama/kategori/harga tidak boleh diubah sampai pesanan selesai.',
				{ [changed[0] ?? 'code']: 'Tidak boleh diubah saat ada reservasi aktif' }
			);
		}
	}
	if (input.stock < activeReserved) {
		return failure(
			409,
			'CONFLICT',
			`Stok tidak boleh lebih kecil dari jumlah yang sedang direservasi (${activeReserved}).`,
			{ stock: `Minimal ${activeReserved}` }
		);
	}

	const changes = await updateProductGuarded(db, id, input, existing, activeReserved, nowText);
	if (changes !== 1) {
		return failure(409, 'CONFLICT', 'Produk berubah bersamaan dengan pesanan baru. Coba lagi.');
	}
	const row = await getProductById(db, id);
	if (!row) return failure(404, 'NOT_FOUND', 'Produk tidak ditemukan.');
	return { ok: true, data: toProductDto({ ...row, reserved_qty: activeReserved }) };
}

export async function deleteProductService(
	db: D1Database,
	id: number,
	now: Date = new Date()
): Promise<ServiceResult<{ id: number }>> {
	const existing = await getProductById(db, id);
	if (!existing) return failure(404, 'NOT_FOUND', 'Produk tidak ditemukan.');
	const changes = await deleteProductGuarded(db, id, existing.code, nowSql(now));
	if (changes !== 1) {
		return failure(409, 'CONFLICT', 'Produk tidak dapat dihapus karena masih ada reservasi aktif.');
	}
	return { ok: true, data: { id } };
}

export async function uploadProductImage(
	bucket: R2Bucket,
	file: unknown
): Promise<ServiceResult<{ image_url: string }>> {
	const validation = await validateImageUpload(file, {
		field: 'image',
		maxBytes: LIMITS.PRODUCT_IMAGE_MAX_BYTES,
		code: 'VALIDATION_ERROR'
	});
	if (!validation.ok) {
		return failure(validation.status, validation.code, validation.message, validation.fieldErrors);
	}
	const key = buildProductObjectKey(validation.ext);
	await bucket.put(key, validation.bytes, {
		httpMetadata: { contentType: validation.mime, cacheControl: 'public, max-age=31536000, immutable' }
	});
	const imageUrl = publicUrlForKey(key);
	if (!imageUrl) return failure(500, 'INTERNAL_ERROR', 'Gagal membuat URL gambar produk.');
	return { ok: true, data: { image_url: imageUrl } };
}
