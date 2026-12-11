#!/usr/bin/env node
/**
 * Smoke test end-to-end Koperasi TWOSRA v2.
 *
 * Menjalankan seluruh alur terhadap Worker yang sedang berjalan:
 *   health -> login admin -> validasi & simpan QRIS -> buat pesanan -> unggah bukti
 *   -> admin setujui -> verifikasi publik -> tandai diambil
 *
 * Prasyarat:
 *   1. `pnpm dev` (atau `pnpm dev:api`) sedang berjalan
 *   2. database lokal sudah dimigrasi & diseed
 *   3. ada akun admin
 *
 * Contoh:
 *   node scripts/e2e-smoke.mjs --user admin --password "PasswordKuat123"
 *   node scripts/e2e-smoke.mjs --base http://127.0.0.1:8787 --keep
 *
 * Script ini membuat 1 pesanan uji nyata di database lokal. Gunakan hanya di development.
 */

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

// ---------------------------------------------------------------------------
// Argumen
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
function arg(name, fallback) {
	const idx = args.indexOf(`--${name}`);
	if (idx === -1) return fallback;
	const value = args[idx + 1];
	if (!value || value.startsWith('--')) return true;
	return value;
}

const BASE = String(arg('base', 'http://127.0.0.1:8787')).replace(/\/$/, '');
const USER = String(arg('user', 'admin'));
const PASSWORD = String(arg('password', 'PasswordKuat123'));
const IMAGE = String(arg('image', path.join('apps', 'web', 'public', 'images', 'logo-img.png')));
const ORIGIN = new URL(BASE).origin;

// ---------------------------------------------------------------------------
// Util QRIS sintetis (struktural valid, bukan merchant nyata)
// ---------------------------------------------------------------------------
function crc16(input) {
	let crc = 0xffff;
	for (let i = 0; i < input.length; i += 1) {
		crc ^= input.charCodeAt(i) << 8;
		for (let bit = 0; bit < 8; bit += 1) {
			crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
		}
	}
	return (crc & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

function tlv(tag, value) {
	return `${tag}${String(value.length).padStart(2, '0')}${value}`;
}

function buildSyntheticStaticQris() {
	const merchantAccount = tlv('00', 'ID.CO.EXAMPLE.WWW') + tlv('01', '936000000000000') + tlv('03', 'UMI');
	const body =
		tlv('00', '01') +
		tlv('01', '11') +
		tlv('26', merchantAccount) +
		tlv('52', '5812') +
		tlv('53', '360') +
		tlv('58', 'ID') +
		tlv('59', 'KOPERASI TWOSRA') +
		tlv('60', 'JAKARTA');
	const withoutCrc = `${body}6304`;
	return `${withoutCrc}${crc16(withoutCrc)}`;
}

// ---------------------------------------------------------------------------
// HTTP client kecil dengan cookie jar (tanpa dependency)
// ---------------------------------------------------------------------------
class HttpClient {
	constructor(base) {
		this.base = base;
		this.cookies = new Map();
	}

	async request(method, pathname, { body, headers = {}, form, expect } = {}) {
		const url = `${this.base}${pathname}`;
		const finalHeaders = { Accept: 'application/json', Origin: ORIGIN, ...headers };
		if (this.cookies.size > 0) {
			finalHeaders.Cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
		}

		let payload;
		if (form) {
			payload = form;
		} else if (body !== undefined) {
			finalHeaders['Content-Type'] = 'application/json';
			payload = JSON.stringify(body);
		}

		const response = await fetch(url, {
			method,
			headers: finalHeaders,
			body: payload,
			redirect: 'manual'
		});
		for (const raw of response.headers.getSetCookie?.() ?? []) {
			const [pair] = raw.split(';');
			const eq = pair.indexOf('=');
			if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
		}

		const text = await response.text();
		let json = null;
		if (text) {
			try {
				json = JSON.parse(text);
			} catch {
				json = null;
			}
		}

		if (expect !== undefined && response.status !== expect) {
			throw new Error(
				`${method} ${pathname} mengharapkan HTTP ${expect}, dapat ${response.status}. ` +
					`Respons: ${text.slice(0, 300)}`
			);
		}
		return { status: response.status, json, text, headers: response.headers };
	}

	get(p, opts) {
		return this.request('GET', p, opts);
	}
	post(p, body, opts = {}) {
		return this.request('POST', p, { ...opts, body: body ?? {} });
	}
	put(p, body, opts = {}) {
		return this.request('PUT', p, { ...opts, body: body ?? {} });
	}
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
let passed = 0;
let failed = 0;

function ok(label, detail = '') {
	passed += 1;
	console.log(`  PASS  ${label}${detail ? ` — ${detail}` : ''}`);
}

function fail(label, error) {
	failed += 1;
	console.log(`  FAIL  ${label} — ${error instanceof Error ? error.message : String(error)}`);
}

async function step(label, fn) {
	try {
		const detail = await fn();
		ok(label, detail);
		return detail;
	} catch (error) {
		fail(label, error);
		throw error;
	}
}
function assert(condition, message) {
	if (!condition) throw new Error(message);
}

function tomorrowWib() {
	const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
	return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function main() {
	console.log(`\nSmoke test Koperasi TWOSRA v2 -> ${BASE}\n`);
	const http = new HttpClient(BASE);

	// 1. Kesehatan & data publik ------------------------------------------------
	const health = await step('health check', async () => {
		const res = await http.get('/api/health', { expect: 200 });
		assert(res.json?.success === true, 'envelope health tidak valid');
		return res.json.data.environment;
	});

	await step('katalog produk', async () => {
		const res = await http.get('/api/products', { expect: 200 });
		const products = res.json?.data?.products;
		assert(
			Array.isArray(products) && products.length > 0,
			'katalog kosong — jalankan pnpm db:seed:local'
		);
		assert(typeof products[0].available_stock === 'number', 'produk tidak mengembalikan available_stock');
		return `${products.length} produk`;
	});

	await step('status toko', async () => {
		const res = await http.get('/api/store', { expect: 200 });
		assert(typeof res.json?.data?.open === 'boolean', 'field open tidak ada');
		return res.json.data.open ? 'buka' : 'tutup';
	});

	// 2. CSRF guard -------------------------------------------------------------
	await step('CSRF menolak POST tanpa Origin', async () => {
		const res = await fetch(`${BASE}/api/orders`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({})
		});
		assert(res.status === 403, `seharusnya 403, dapat ${res.status}`);
		return 'HTTP 403';
	});

	// 3. Login admin ------------------------------------------------------------
	await step('login admin', async () => {
		const res = await http.post('/api/admin/login', { username: USER, password: PASSWORD });
		assert(
			res.status === 200 && res.json?.success === true,
			'login gagal — cek --user/--password dan akun admin'
		);
		assert(http.cookies.size > 0, 'cookie sesi tidak ter-set');
		return res.json.data.username;
	});

	// 4. QRIS ------------------------------------------------------------------
	const staticPayload = buildSyntheticStaticQris();
	await step('validasi string QRIS', async () => {
		const res = await http.post(
			'/api/admin/settings/validate-qris',
			{ payload: staticPayload },
			{ expect: 200 }
		);
		const data = res.json?.data;
		assert(data?.valid === true, `payload QRIS ditolak: ${JSON.stringify(data?.errors ?? [])}`);
		assert(data.already_dynamic === false, 'payload uji seharusnya statis');
		assert(
			typeof data.preview_qr_svg === 'string' && data.preview_qr_svg.startsWith('<svg'),
			'preview QR tidak ada'
		);
		return `${data.merchant_name} / ${data.method}`;
	});

	await step('simpan pengaturan QRIS & buka toko', async () => {
		const res = await http.put(
			'/api/admin/settings',
			{
				store_open: true,
				store_note: null,
				qris_payload: staticPayload,
				qris_merchant_name: 'KOPERASI TWOSRA',
				admin_wa_number: '081234567890'
			},
			{ expect: 200 }
		);
		assert(res.json?.data?.qris_payload === staticPayload, 'qris_payload tidak tersimpan');
		return 'tersimpan';
	});

	// 5. Buat pesanan ----------------------------------------------------------
	let orderToken = '';
	let orderId = '';
	let totalAmount = 0;
	let availableBefore = 0;
	let productCode = '';

	await step('buat pesanan', async () => {
		const catalog = await http.get('/api/products', { expect: 200 });
		const product = catalog.json.data.products.find((item) => item.available_stock > 0);
		assert(product, 'tidak ada produk dengan stok tersedia');
		productCode = product.code;
		availableBefore = product.available_stock;

		const res = await http.post(
			'/api/orders',
			{
				customer: {
					name: 'Uji Otomatis',
					class: 'XI TKJ',
					wa_number: '081234567890',
					pickup_date: tomorrowWib(),
					pickup_slot: 'ISTIRAHAT_1'
				},
				items: [{ code: product.code, quantity: 1 }]
			},
			{ expect: 201 }
		);

		const data = res.json?.data;
		assert(data?.order?.lookup_token, 'lookup_token tidak ada');
		assert(data.order.verification_token, 'verification_token tidak ada');
		assert(
			data.order.total_amount === data.order.subtotal + data.order.unique_code,
			'total != subtotal + kode unik'
		);
		assert(data.order.unique_code >= 1 && data.order.unique_code <= 99, 'kode unik di luar 1..99');
		assert(data.payment?.qr_svg?.startsWith('<svg'), 'qr_svg tidak valid');
		assert(data.payment.qris_string !== staticPayload, 'QRIS tidak berubah menjadi dinamis');
		assert(
			data.payment.qris_string.slice(-4) !== staticPayload.slice(-4) || data.payment.amount > 0,
			'CRC QRIS tidak dihitung ulang'
		);

		orderToken = data.order.lookup_token;
		orderId = data.order.id;
		totalAmount = data.order.total_amount;
		return `${orderId} ${product.code} total ${totalAmount} (kode unik ${data.order.unique_code})`;
	});

	await step('baca pesanan lewat token', async () => {
		const res = await http.get(`/api/orders/${orderToken}`, { expect: 200 });
		assert(res.json.data.status === 'MENUNGGU_PEMBAYARAN', `status tak terduga: ${res.json.data.status}`);
		assert(res.json.data.can_upload_proof === true, 'can_upload_proof seharusnya true');
		return res.json.data.status;
	});

	// 6. Unggah bukti ----------------------------------------------------------
	await step('unggah bukti pembayaran', async () => {
		assert(existsSync(IMAGE), `file gambar uji tidak ditemukan: ${IMAGE}`);
		const buffer = await readFile(IMAGE);
		const form = new FormData();
		form.append('proof', new Blob([buffer], { type: 'image/png' }), 'bukti.png');
		const res = await http.request('POST', `/api/orders/${orderToken}/proof`, { form, expect: 200 });
		assert(res.json?.success === true, 'unggah bukti gagal');
		const after = await http.get(`/api/orders/${orderToken}`, { expect: 200 });
		assert(
			after.json.data.status === 'MENUNGGU_VERIFIKASI',
			`status setelah unggah: ${after.json.data.status}`
		);
		return 'MENUNGGU_VERIFIKASI';
	});

	await step('bukti tidak dapat diakses publik lewat /api/files', async () => {
		const res = await http.get('/api/files/proofs/apa-saja.png');
		assert(res.status === 404, `seharusnya 404, dapat ${res.status}`);
		return 'HTTP 404';
	});

	// 7. Admin menyetujui ------------------------------------------------------
	await step('admin melihat antrean verifikasi', async () => {
		const res = await http.get('/api/admin/orders?status=MENUNGGU_VERIFIKASI&limit=100', { expect: 200 });
		const found = res.json.data.items.some((item) => item.id === orderId);
		assert(found, 'pesanan uji tidak ada di antrean verifikasi');
		return `${res.json.data.total} pesanan menunggu`;
	});

	await step('admin menyetujui pembayaran', async () => {
		const res = await http.post(
			`/api/admin/orders/${orderId}/approve`,
			{ verified_amount: totalAmount, note: 'smoke test' },
			{ expect: 200 }
		);
		assert(res.json.data.status === 'DIBAYAR', `status setelah approve: ${res.json.data.status}`);
		return 'DIBAYAR';
	});

	await step('approve kedua ditolak (idempoten)', async () => {
		const res = await http.post(`/api/admin/orders/${orderId}/approve`, { verified_amount: totalAmount });
		assert(res.status === 409, `seharusnya 409, dapat ${res.status}`);
		return 'HTTP 409';
	});

	await step('stok berkurang setelah approve', async () => {
		const catalog = await http.get('/api/products', { expect: 200 });
		const product = catalog.json.data.products.find((item) => item.code === productCode);
		assert(product, 'produk hilang dari katalog');
		assert(
			product.available_stock === availableBefore - 1,
			`stok tersedia ${product.available_stock}, seharusnya ${availableBefore - 1}`
		);
		return `${availableBefore} -> ${product.available_stock}`;
	});

	// 8. Verifikasi publik -----------------------------------------------------
	await step('verifikasi publik valid', async () => {
		const order = await http.get(`/api/orders/${orderToken}`, { expect: 200 });
		const token = order.json.data.verification_token;
		assert(token, 'verification_token tidak dikembalikan');
		const res = await http.get(`/api/verify/${token}`, { expect: 200 });
		assert(res.json.data.valid === true, 'verifikasi publik menyatakan tidak valid');
		assert(res.json.data.status === 'DIBAYAR', `status verifikasi: ${res.json.data.status}`);
		assert(!('wa_number' in res.json.data), 'verifikasi publik membocorkan wa_number');
		return res.json.data.order_id;
	});

	// 9. Pengambilan -----------------------------------------------------------
	await step('tandai barang sudah diambil', async () => {
		const res = await http.post(`/api/admin/orders/${orderId}/pickup`, {}, { expect: 200 });
		assert(res.json.data.pickup_status === 'SUDAH_DIAMBIL', 'pickup_status tidak berubah');
		return 'SUDAH_DIAMBIL';
	});

	await step('verifikasi publik menampilkan status pengambilan', async () => {
		const order = await http.get(`/api/orders/${orderToken}`, { expect: 200 });
		const res = await http.get(`/api/verify/${order.json.data.verification_token}`, { expect: 200 });
		assert(res.json.data.pickup_status === 'SUDAH_DIAMBIL', 'status pengambilan tidak tercermin');
		return res.json.data.pickup_status;
	});

	await step('logout admin', async () => {
		const res = await http.post('/api/admin/logout', {}, { expect: 200 });
		assert(res.json?.success === true, 'logout gagal');
		return 'ok';
	});

	console.log(`\nSelesai: ${passed} lulus, ${failed} gagal.`);
	console.log(
		`Environment: ${health}. Pesanan uji yang dibuat: ${orderId} (${productCode}, ${totalAmount}).`
	);
	if (!arg('keep', false)) console.log('Pesanan uji TIDAK dihapus otomatis (tidak ada endpoint hapus).');
	console.log('');
	process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
	console.error(`\nSmoke test berhenti: ${error instanceof Error ? error.message : String(error)}\n`);
	console.error('Pastikan Worker berjalan, database sudah dimigrasi + diseed, dan kredensial admin benar.');
	process.exit(1);
});
