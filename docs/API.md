# Kontrak API — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-12
- Owner: Tim Koperasi TWOSRA
- Scope: kontrak REST antara Worker (`apps/api`) dan frontend (`apps/web`)

## 1. Prinsip Umum

| Aspek             | Aturan                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Base path         | Semua endpoint di bawah `/api`. Selain itu dilayani sebagai aset statis/SPA.                                                                                                               |
| Format            | JSON UTF-8. Pengecualian: unggah file memakai `multipart/form-data`.                                                                                                                       |
| Envelope sukses   | `{ "success": true, "data": <payload> }`                                                                                                                                                   |
| Envelope gagal    | `{ "success": false, "code": "<ApiErrorCode>", "message": "...", "fieldErrors?": {...} }`                                                                                                  |
| Status HTTP       | 200/201 sukses, 400 validasi, 401 belum login, 403 terlarang/toko tutup, 404 tidak ditemukan, 409 konflik status, 413 file terlalu besar, 422 validasi field, 429 rate limit, 500 internal |
| Waktu             | Semua timestamp dikirim ISO-8601 UTC (`2026-12-12T02:17:34.000Z`). Frontend mengubah ke WIB.                                                                                               |
| Uang              | Integer rupiah penuh. Tidak ada desimal, tidak ada fee gateway.                                                                                                                            |
| Idempotensi       | Aksi admin (`approve`/`reject`/`pickup`) memakai CAS `WHERE status = ...`; aksi ganda → `409`.                                                                                             |
| Autentikasi admin | Cookie `twosra_admin` (HttpOnly, Secure, SameSite=Strict) berisi JWT 1 jam.                                                                                                                |
| CSRF              | Semua `POST`/`PUT`/`DELETE` wajib lolos cek `Origin`/`Referer`. Tanpa header → wajib `x-internal-key` = `INTERNAL_WEBHOOK_KEY`.                                                            |
| Rate limit        | D1 fixed-window. Lihat tabel per endpoint di §8.                                                                                                                                           |

## 2. Model Status Pesanan

```
MENUNGGU_PEMBAYARAN --unggah bukti--> MENUNGGU_VERIFIKASI
        |                                    |
     batal                               +----+----+
        v                                |         |
   DIBATALKAN                         DIBAYAR   DITOLAK
                                             (unggah ulang)
        |                                        |
        +--------- lewat expires_at ---------> KEDALUWARSA
```

- `MENUNGGU_PEMBAYARAN`: pesanan dibuat, stok direservasi, QR dinamis tersedia. `can_upload_proof = true`.
- `MENUNGGU_VERIFIKASI`: bukti sudah diunggah. `expires_at` diperpanjang otomatis menjadi `now + 24 jam` agar stok tidak lepas saat admin belum sempat mengecek.
- `DIBAYAR`: admin menyetujui. Stok fisik dipotong, reservasi `CONSUMED`, `paid_at` diisi.
- `DITOLAK`: admin menolak dengan alasan. Reservasi **tidak** dilepas — siswa boleh unggah ulang (maks. 5 kali). Bila siswa tidak unggah ulang sampai `expires_at` → `KEDALUWARSA`.
- `KEDALUWARSA`: cron/deadline melepas reservasi.
- `DIBATALKAN`: siswa membatalkan sebelum ada bukti.

`pickup_status` terpisah dan satu arah: `BELUM_DIAMBIL` → `SUDAH_DIAMBIL` (hanya via admin).

## 3. Endpoint Publik & Siswa

### `GET /api/health`

Cek kesehatan + timestamp server.

```json
{ "success": true, "data": { "ok": true, "time": "2026-12-12T02:17:34.000Z", "environment": "production" } }
```

### `GET /api/products`

Katalog publik. Stok yang dikirim adalah **stok tersedia** (stok fisik − reservasi aktif), bukan stok mentah.

```json
{
  "success": true,
  "data": {
    "products": [
      {
        "id": 1,
        "code": "P001",
        "name": "Pulpen",
        "price": 3000,
        "category": "Alat Tulis",
        "image_url": "/api/files/products/abc.webp",
        "stock": 42,
        "available_stock": 40,
        "created_at": "..."
      }
    ]
  }
}
```

### `GET /api/store`

Status toko + info QRIS publik (tanpa membocorkan string QRIS merchant).

```json
{
  "success": true,
  "data": {
    "app_name": "Koperasi TWOSRA",
    "open": true,
    "note": null,
    "qris_merchant_name": "KOPERASI TWOSRA",
    "qris_image_url": "/api/files/qris/xyz.png",
    "admin_wa_number": "081234567890"
  }
}
```

### `POST /api/orders` — buat pesanan + QRIS dinamis

Rate limit: 10 / 10 menit / IP.

Request:

```json
{
  "customer": {
    "name": "Ahmad Fauzi",
    "class": "XI TKJ",
    "wa_number": "081234567890",
    "pickup_date": "2026-12-13",
    "pickup_slot": "ISTIRAHAT_1"
  },
  "items": [{ "code": "P001", "quantity": 2 }]
}
```

Server wajib:

1. Validasi `Origin`/CSRF dan rate limit.
2. Tolak bila `store_open = 0` → `403 STORE_CLOSED`.
3. Validasi payload dengan `createOrderSchema`.
4. Validasi `pickup_date` ∈ [hari ini WIB, hari ini + 7 hari] → `422`.
5. Ambil produk dari DB, hitung `subtotal` **dari DB** (harga browser tidak dipercaya).
6. Tolak `subtotal < 1000` → `400 VALIDATION_ERROR`.
7. Alokasikan **kode unik acak 1..99** sehingga `subtotal + kode` belum dipakai pesanan aktif lain (index unik parsial menjadi jaring terakhir; bentrok → ulangi maks. 10×).
8. Ambil `qris_payload` dari `app_settings`. Bila kosong → `503 PAYMENT_NOT_CONFIGURED`.
9. Konversi string QRIS statis → dinamis dengan nominal `total_amount`, render SVG QR.
10. Simpan `orders` + `order_items` + `stock_reservations` dalam satu `DB.batch()`.
11. Kirim notifikasi Telegram (non-blocking, tidak boleh menggagalkan request).

Response `201`:

```json
{
  "success": true,
  "data": {
    "order": { "...StudentOrderDto": true },
    "payment": {
      "qris_string": "00020101021226...6304ABCD",
      "qr_svg": "<svg ...>...</svg>",
      "merchant_name": "KOPERASI TWOSRA",
      "amount": 25037,
      "unique_code": 37,
      "expires_at": "2026-12-12T04:17:34.000Z"
    }
  }
}
```

### `GET /api/orders/:lookupToken`

Status pesanan untuk siswa (token rahasia, bukan ID pesanan).

```json
{
  "success": true,
  "data": {
    "id": "ORD-20261212-AB12CD",
    "lookup_token": "...",
    "verification_token": "...",
    "status": "MENUNGGU_PEMBAYARAN",
    "pickup_status": "BELUM_DIAMBIL",
    "customer_name": "Ahmad Fauzi",
    "customer_class": "XI TKJ",
    "pickup_date": "2026-12-13",
    "pickup_slot": "ISTIRAHAT_1",
    "pickup_slot_label": "Istirahat 1",
    "pickup_slot_time": "09:30 – 09:45",
    "subtotal": 25000,
    "unique_code": 37,
    "total_amount": 25037,
    "created_at": "...",
    "expires_at": "...",
    "paid_at": null,
    "picked_up_at": null,
    "proof_uploaded_at": null,
    "rejection_reason": null,
    "can_upload_proof": true,
    "can_cancel": true,
    "payment": {
      "qris_string": "00020101021226...6304ABCD",
      "qr_svg": "<svg ...>...</svg>",
      "merchant_name": "KOPERASI TWOSRA",
      "amount": 25037,
      "unique_code": 37,
      "expires_at": "2026-12-12T04:17:34.000Z"
    },
    "items": [
      {
        "product_code": "P001",
        "product_name": "Pulpen",
        "unit_price": 3000,
        "quantity": 2,
        "line_total": 6000
      }
    ],
    "history": [{ "status": "MENUNGGU_PEMBAYARAN", "at": "..." }]
  }
}
```

`payment` hanya diisi (non-null) saat `status = MENUNGGU_PEMBAYARAN`; dibangun ulang dari snapshot `orders.qris_payload` agar siswa yang membuka ulang tautan tetap bisa membayar. Status lain → `payment: null`. `payment.qris_string` tidak pernah diekspos lewat DTO admin/publik lain.

`history` diturunkan dari `created_at`, `proof_uploaded_at`, `reviewed_at`/`paid_at` + `payment_reviews` — tidak ada tabel tambahan.

### `POST /api/orders/:lookupToken/proof` — unggah bukti bayar

Rate limit: 8 / 10 menit / IP. `multipart/form-data`, field `proof`.

Aturan validasi file:

- Ukuran ≤ 3 MB (`PROOF_MAX_BYTES`), MIME ∈ `image/jpeg|image/png|image/webp`, dan **magic bytes** harus cocok dengan MIME (jangan percaya header).
- Hash SHA-256 dihitung; bila hash sama dengan pesanan lain → catat ke Telegram Security (bukan penolakan otomatis).
- Simpan ke R2 dengan key `proofs/<orderId>/<timestamp>-<rand>.<ext>`.
- Maksimal 5 unggahan per pesanan (`proof_attempts`) → `429`/`409` `CONFLICT`.

Transisi: `MENUNGGU_PEMBAYARAN` **atau** `DITOLAK` → `MENUNGGU_VERIFIKASI`. Lainnya → `409 INVALID_ORDER_STATUS`.
Saat transisi: set `proof_*`, `proof_attempts + 1`, `expires_at = now + 24 jam`, perpanjang `stock_reservations.expires_at` untuk reservasi `RESERVED`.

### `GET /api/orders/:lookupToken/proof`

Stream gambar bukti. Hanya untuk token pesanan yang benar. `Content-Type` dari metadata, `Cache-Control: private, no-store`.

### `POST /api/orders/:lookupToken/cancel`

Hanya `MENUNGGU_PEMBAYARAN` dan belum ada bukti. → `DIBATALKAN` + release reservasi.

### `GET /api/verify/:verificationToken`

Verifikasi publik. Tidak mengekspos nomor WA, alamat, atau token lain.
Token tidak dikenal → `404 NOT_FOUND` (frontend menampilkan "struk tidak ditemukan"), bukan
respons `valid: false` agar tidak ada beda perlakuan antara "salah token" dan "token tidak ada".

```json
{
  "success": true,
  "data": {
    "valid": true, "order_id": "ORD-20261212-AB12CD", "customer_name": "Ahmad Fauzi",
    "customer_class": "XI TKJ", "status": "DIBAYAR", "pickup_status": "SUDAH_DIAMBIL",
    "total_amount": 25037, "created_at": "...", "paid_at": "...", "picked_up_at": "...",
    "items": [ ... ]
  }
}
```

### `GET /api/files/products/:key` dan `GET /api/files/qris/:key`

Aset publik dari R2 (hanya prefix `products/` dan `qris/`). Prefix `proofs/` **tidak boleh** dilayani route ini.

## 4. Endpoint Admin

Semua route di bawah `/api/admin` (kecuali `login`) wajib cookie sesi valid.

### `POST /api/admin/login`

Rate limit: 8 / 15 menit / IP. Body `{ username, password }`.
Sukses → set cookie sesi, `{ success: true, data: { username, last_login_at } }`.
Password salah → `401 UNAUTHORIZED` (pesan seragam, jangan bocorkan username ada/tidak).
Login baru mengganti `active_session_id` → sesi lama otomatis ditolak `401 SESSION_REPLACED`.

### `POST /api/admin/logout`

Hapus cookie + `active_session_id`.

### `GET /api/admin/session`

`{ username, last_login_at }`.

### `POST /api/admin/password`

Body `{ current_password, new_password, confirm_password }`. Validasi password kuat, lalu **invalidasi semua sesi** (hapus cookie juga) → admin wajib login ulang.

### `GET /api/admin/orders?status=&search=&from=&to=&page=&limit=`

Daftar pesanan dengan pagination. `status` boleh `ALL` atau salah satu `OrderStatus`.

```json
{
  "success": true,
  "data": {
    "items": [{ "...AdminOrderSummaryDto": true }],
    "page": 1,
    "limit": 20,
    "total": 57,
    "total_pages": 3
  }
}
```

### `GET /api/admin/orders/:id`

Detail + `reviews[]` + `proof_url` (`/api/admin/orders/:id/proof` atau `null`).

### `GET /api/admin/orders/:id/proof`

Stream bukti bayar untuk admin.

### `POST /api/admin/orders/:id/approve`

Body `{ verified_amount, note?, override_mismatch? }`.

1. CAS `UPDATE orders SET status='DIBAYAR' ... WHERE id=? AND status='MENUNGGU_VERIFIKASI'`. `changes = 0` → `409`.
2. Bila `verified_amount !== total_amount` dan `override_mismatch !== true` → `409 AMOUNT_MISMATCH` (nominal diterima vs tagihan).
3. Dalam satu `DB.batch()`: update order (`DIBAYAR`, `paid_at`, `reviewed_by`, `reviewed_at`, `verified_amount`), potong `products.stock`, ubah reservasi → `CONSUMED`, insert `payment_reviews`.
4. Notifikasi Telegram topic `Order`.

Response `{ success: true, data: { ...AdminOrderDetailDto } }`.

### `POST /api/admin/orders/:id/reject`

Body `{ reason, note? }`. CAS dari `MENUNGGU_VERIFIKASI` → `DITOLAK`. Reservasi tetap `RESERVED` (menunggu unggah ulang sampai `expires_at`). Insert `payment_reviews`.

### `POST /api/admin/orders/:id/pickup`

Hanya dari `DIBAYAR` + `pickup_status='BELUM_DIAMBIL'` → `SUDAH_DIAMBIL` + `picked_up_at`. Tanpa notifikasi Telegram rutin.

### `GET /api/admin/orders/export.csv`

CSV (`text/csv`, `Content-Disposition: attachment`) berisi pesanan `DIBAYAR` saja, kolom:
`order_id,created_at,paid_at,customer_name,customer_class,wa_number,pickup_date,pickup_slot,items,subtotal,unique_code,total_amount,pickup_status`.

### `GET /api/admin/products` — semua produk (termasuk stok fisik & reservasi)

### `POST /api/admin/products` — body `productInputSchema`

### `PUT /api/admin/products/:id`

### `DELETE /api/admin/products/:id`

Guard: tolak perubahan `code`/`name`/`category`/`price` dan penghapusan bila ada reservasi aktif untuk produk itu → `409`. Tolak `stock` < jumlah reservasi aktif.

### `POST /api/admin/products/image`

`multipart/form-data` field `image`. Validasi MIME + magic bytes + ≤ 3 MB. Simpan ke R2 `products/<uuid>.<ext>`. Response `{ image_url }`.

### `GET /api/admin/settings`

`AdminSettingsDto` (termasuk `qris_payload` penuh).

### `PUT /api/admin/settings`

Body `settingsUpdateSchema`. `store_open` wajib; field lain (`qris_payload`, `qris_merchant_name`, `admin_wa_number`, `store_note`) **opsional** — field yang tidak dikirim tidak diubah, jadi `{ "store_open": false }` valid untuk menutup toko tanpa menyentuh QRIS. Bila `qris_payload` dikirim/berubah, validasi dulu dengan modul QRIS (harus statis & CRC valid) → `422 QRIS_INVALID`.

### `POST /api/admin/settings/qris-image`

Unggah foto QRIS merchant (opsional, hanya tampilan). ≤ 1 MB. Simpan `qris/<uuid>.<ext>`, isi `qris_image_key`.

### `DELETE /api/admin/settings/qris-image`

### `POST /api/admin/settings/validate-qris`

Body `{ payload }` → `QrisValidationDto`. Dipakai form pengaturan untuk pratinjau: nama merchant, kota, status statis/dinamis, contoh QR dinamis nominal percobaan (`dynamic_preview`, `preview_qr_svg`).

### `GET /api/admin/stats?from=&to=`

Statistik **hanya dari pesanan `DIBAYAR`** (jangan pernah menjumlahkan pesanan pending).

```json
{
  "success": true,
  "data": {
    "range": { "from": "2026-12-01", "to": "2026-12-31", "label": "Bulan ini" },
    "kpi": {
      "gross_revenue": 1250000,
      "net_revenue": 1250000,
      "paid_orders": 48,
      "items_sold": 130,
      "average_order_value": 26041,
      "pending_verification": 3,
      "waiting_payment": 5
    },
    "series": [{ "date": "2026-12-01", "revenue": 25000, "orders": 1 }],
    "top_products": [{ "product_code": "P001", "product_name": "Pulpen", "quantity": 40, "revenue": 120000 }],
    "status_counts": [{ "status": "DIBAYAR", "count": 48 }]
  }
}
```

Catatan: tidak ada fee gateway lagi, sehingga `gross_revenue === net_revenue === Σ total_amount` (termasuk kode unik).

### `GET /api/admin/image-policy`

`{ allowed_domains: ["images.pexels.com", ...] }` untuk validasi URL gambar eksternal di form produk.

## 5. Aturan Stok

- `products.stock` = stok fisik.
- Stok tersedia = `stock − Σ quantity reservasi RESERVED yang belum expired`.
- Reserve terjadi saat pesanan dibuat, dalam batch yang sama dengan insert order.
- Reserve gagal bila stok tersedia < quantity → `409 STOCK_INSUFFICIENT` (sertakan produk yang bentrok).
- Release terjadi saat: batal, kedaluwarsa, atau reject yang tidak dilanjutkan.
- Consume terjadi saat approve: `stock = stock - qty` + reservasi `CONSUMED`.
- Cron `*/10 * * * *` dan lazy sweep sebelum operasi stok melepas reservasi kedaluwarsa.

## 6. QRIS Dinamis

Modul: `packages/qris` (port dari [verssache/qris-dinamis](https://github.com/verssache/qris-dinamis), MIT).

- `parseQRIS(payload)` → struktur TLV (merchant name, city, method, CRC).
- `validateQRIS(payload)` → `{ valid, errors[] }` (struktur + CRC16-CCITT).
- `convertToDynamic(payload, amount)` → string baru: tag `01` = `12` (dinamis), sisipkan tag `54` = nominal, hitung ulang CRC tag `63`.
- `renderQrSvg(text, options?)` → SVG string untuk ditampilkan.
- Payload yang **sudah dinamis** (punya tag 54 / tag 01 = 12) harus ditolak di pengaturan admin dengan pesan agar admin memakai QRIS statis.
- Nominal QRIS = `total_amount` (subtotal + kode unik). Tidak ada tag fee (`55/56/57`).

## 7. Keamanan

1. **Harga & total tidak pernah dipercaya dari browser.** Selalu hitung ulang dari DB.
2. **Bukti bayar bukan aset publik.** Prefix `proofs/` hanya disajikan lewat route yang memverifikasi token pesanan atau sesi admin.
3. **Magic bytes** wajib dicek untuk semua unggahan; jangan hanya `Content-Type`.
4. **CSRF** untuk semua request mutating; cookie admin `SameSite=Strict`.
5. **Single session admin**; ganti password mengakhiri semua sesi.
6. **Rate limit** per IP pada login, buat pesanan, unggah bukti.
7. **Jangan bocorkan token**: `lookup_token`, `verification_token`, `qris_payload` penuh tidak boleh masuk log; potong/mask.
8. **Error seragam** untuk login gagal.
9. **Header keamanan**: CSP ketat (tanpa CDN eksternal — semua aset di-bundle), `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS.
10. **Validasi environment** saat request pertama: `JWT_SECRET` (≥32 char) wajib; `ENVIRONMENT` wajib.

## 8. Ringkasan Rate Limit

| Namespace      | Batas | Window   | Kunci |
| -------------- | ----- | -------- | ----- |
| `order-create` | 10    | 10 menit | IP    |
| `proof-upload` | 8     | 10 menit | IP    |
| `admin-login`  | 8     | 15 menit | IP    |
| `order-read`   | 120   | 10 menit | IP    |
| `admin-mutate` | 240   | 10 menit | IP    |

Respons `429`: `{ "success": false, "code": "RATE_LIMITED", "message": "...", "retry_after_seconds": 120 }`.

## 9. Notifikasi Telegram (opsional)

Bila `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` diisi:

| Event                                               | Topic      |
| --------------------------------------------------- | ---------- |
| Pesanan baru dibuat                                 | `Order`    |
| Bukti bayar diunggah                                | `Order`    |
| Admin approve/reject                                | `Order`    |
| Bukti duplikat antar pesanan                        | `Security` |
| Login admin gagal berulang / rate limit             | `Security` |
| Login admin sukses, ganti password, ubah pengaturan | `Admin`    |

Notifikasi tidak pernah menggagalkan request utama (`waitUntil`, error ditelan + di-log).
