import {
	LIMITS,
	type AdminSettingsDto,
	type QrisValidationDto,
	type SettingsUpdateInput,
	type StorePublicDto
} from '@koperasi/shared';
import { convertToDynamic, parseQris, renderQrSvg, validateQris } from '@koperasi/qris';
import type { Bindings } from '../types';
import { appNameOf } from '../lib/env';
import { nowSql } from '../lib/time';
import { insertAuditLogSafe } from '../db/audit';
import {
	getSettings,
	setQrisImageKey,
	updateSettings,
	type SettingsPatch,
	type SettingsRow
} from '../db/settings';
import type { TelegramNotifier } from '../lib/telegram';
import { notifyAdminEvent } from '../lib/telegram';
import { buildQrisObjectKey, publicUrlForKey, validateImageUpload } from './images';
import { failure, type ServiceResult } from './result';

/** Nominal percobaan untuk pratinjau QR dinamis di form pengaturan. */
export const QRIS_PREVIEW_AMOUNT = 10_000;

function toAdminSettings(row: SettingsRow | null): AdminSettingsDto {
	return {
		store_open: Number(row?.store_open ?? 1) === 1,
		store_note: row?.store_note ?? null,
		qris_payload: row?.qris_payload ?? null,
		qris_merchant_name: row?.qris_merchant_name ?? null,
		qris_image_url: publicUrlForKey(row?.qris_image_key ?? null),
		admin_wa_number: row?.admin_wa_number ?? null,
		open_time: row?.open_time ?? null,
		close_time: row?.close_time ?? null,
		updated_at: row?.updated_at ?? null,
		updated_by: row?.updated_by ?? null
	};
}

export async function getAdminSettings(db: D1Database): Promise<ServiceResult<AdminSettingsDto>> {
	const row = await getSettings(db);
	if (!row) return failure(500, 'INTERNAL_ERROR', 'Konfigurasi toko belum tersedia.');
	return { ok: true, data: toAdminSettings(row) };
}

/** Info toko publik: tanpa membocorkan string QRIS merchant. */
export async function getStorePublic(db: D1Database, env: Bindings): Promise<StorePublicDto> {
	const row = await getSettings(db);
	return {
		app_name: appNameOf(env),
		open: Number(row?.store_open ?? 0) === 1,
		note: row?.store_note ?? null,
		qris_merchant_name: row?.qris_merchant_name ?? null,
		qris_image_url: publicUrlForKey(row?.qris_image_key ?? null),
		admin_wa_number: row?.admin_wa_number ?? null,
		open_time: row?.open_time ?? null,
		close_time: row?.close_time ?? null
	};
}

/** Validasi payload QRIS untuk form pengaturan + pratinjau QR dinamis. */
export function validateQrisPayload(payload: string): QrisValidationDto {
	const validation = validateQris(payload);
	let merchantName: string | null = null;
	let merchantCity: string | null = null;
	let method: 'static' | 'dynamic' = 'static';
	let alreadyDynamic = false;
	let dynamicPreview: string | null = null;
	let previewSvg: string | null = null;

	try {
		const parsed = parseQris(payload);
		merchantName = parsed.merchantName || null;
		merchantCity = parsed.merchantCity || null;
		method = parsed.method;
		alreadyDynamic = parsed.method === 'dynamic' || parsed.amount !== undefined;
		if (validation.valid && !alreadyDynamic) {
			dynamicPreview = convertToDynamic(payload, QRIS_PREVIEW_AMOUNT);
			previewSvg = renderQrSvg(dynamicPreview, { cellSize: 3, margin: 2 });
		}
	} catch {
		// Error struktur sudah tercatat pada `validation.errors`.
	}

	return {
		valid: validation.valid,
		errors: validation.errors,
		merchant_name: merchantName,
		merchant_city: merchantCity,
		method,
		dynamic_preview: dynamicPreview,
		preview_qr_svg: previewSvg,
		already_dynamic: alreadyDynamic
	};
}

type SaveSettingsParams = {
	db: D1Database;
	input: SettingsUpdateInput;
	actor: string;
	ip: string;
	notify: TelegramNotifier;
	now?: Date;
};

export async function saveSettings(params: SaveSettingsParams): Promise<ServiceResult<AdminSettingsDto>> {
	const { db, input, actor, ip, notify } = params;
	const nowText = nowSql(params.now ?? new Date());
	const qrisPayload = input.qris_payload;

	// QRIS hanya divalidasi/ditulis bila field-nya dikirim (opsional saat tutup toko).
	let qris: QrisValidationDto | null = null;
	if (qrisPayload !== undefined) {
		qris = validateQrisPayload(qrisPayload);
		if (!qris.valid) {
			return failure(422, 'QRIS_INVALID', 'String QRIS tidak valid.', {
				qris_payload: qris.errors[0] ?? 'String QRIS tidak valid'
			});
		}
		if (qris.already_dynamic) {
			return failure(
				422,
				'QRIS_INVALID',
				'String QRIS yang disimpan harus statis (tanpa nominal). Ubah QRIS dinamis menjadi statis terlebih dahulu.',
				{ qris_payload: 'Gunakan string QRIS statis merchant' }
			);
		}
	}

	const patch: SettingsPatch = { store_open: input.store_open };
	if (input.store_note !== undefined) patch.store_note = input.store_note;
	if (qrisPayload !== undefined) patch.qris_payload = qrisPayload;
	if (input.admin_wa_number !== undefined) patch.admin_wa_number = input.admin_wa_number;
	if (input.open_time !== undefined) patch.open_time = input.open_time;
	if (input.close_time !== undefined) patch.close_time = input.close_time;

	const merchantName =
		input.qris_merchant_name !== undefined
			? input.qris_merchant_name
			: qrisPayload !== undefined
				? (qris?.merchant_name ?? null)
				: undefined;
	if (merchantName !== undefined) patch.qris_merchant_name = merchantName;

	await updateSettings(db, patch, actor, nowText);
	await insertAuditLogSafe(db, {
		actor,
		action: 'SETTINGS_UPDATE',
		target: 'app_settings',
		detail: `open=${patch.store_open ? 1 : 0};fields=${Object.keys(patch).join(',')}`,
		ip,
		nowSql: nowText
	});
	notifyAdminEvent(notify, 'Pengaturan koperasi diubah', [
		`Admin: ${actor}`,
		`Toko dibuka: ${patch.store_open ? 'ya' : 'tidak'}`,
		`QRIS diubah: ${qrisPayload !== undefined ? 'ya' : 'tidak'}`
	]);

	const row = await getSettings(db);
	return { ok: true, data: toAdminSettings(row) };
}

export async function uploadQrisImage(params: {
	db: D1Database;
	bucket: R2Bucket;
	file: unknown;
	actor: string;
	now?: Date;
}): Promise<ServiceResult<{ image_url: string }>> {
	const { db, bucket, file, actor } = params;
	const nowText = nowSql(params.now ?? new Date());
	const validation = await validateImageUpload(file, {
		field: 'image',
		maxBytes: LIMITS.QRIS_IMAGE_MAX_BYTES,
		code: 'VALIDATION_ERROR'
	});
	if (!validation.ok) {
		return failure(validation.status, validation.code, validation.message, validation.fieldErrors);
	}

	const existing = await getSettings(db);
	const key = buildQrisObjectKey(validation.ext);
	await bucket.put(key, validation.bytes, {
		httpMetadata: { contentType: validation.mime, cacheControl: 'public, max-age=86400' }
	});
	await setQrisImageKey(db, key, actor, nowText);
	if (existing?.qris_image_key && existing.qris_image_key !== key) {
		await bucket.delete(existing.qris_image_key).catch(() => undefined);
	}
	await insertAuditLogSafe(db, {
		actor,
		action: 'QRIS_IMAGE_UPLOAD',
		target: 'app_settings',
		detail: key,
		ip: null,
		nowSql: nowText
	});

	const imageUrl = publicUrlForKey(key);
	if (!imageUrl) return failure(500, 'INTERNAL_ERROR', 'Gagal membuat URL gambar QRIS.');
	return { ok: true, data: { image_url: imageUrl } };
}

export async function removeQrisImage(params: {
	db: D1Database;
	bucket: R2Bucket;
	actor: string;
	now?: Date;
}): Promise<ServiceResult<{ ok: true }>> {
	const { db, bucket, actor } = params;
	const nowText = nowSql(params.now ?? new Date());
	const existing = await getSettings(db);
	// Kosongkan referensi dulu, baru hapus objek. Urutan sebaliknya bisa meninggalkan
	// `qris_image_key` yang menunjuk objek yang sudah hilang bila update DB gagal.
	await setQrisImageKey(db, null, actor, nowText);
	if (existing?.qris_image_key) {
		await bucket.delete(existing.qris_image_key).catch(() => undefined);
	}
	await insertAuditLogSafe(db, {
		actor,
		action: 'QRIS_IMAGE_DELETE',
		target: 'app_settings',
		detail: null,
		ip: null,
		nowSql: nowText
	});
	return { ok: true, data: { ok: true } };
}
