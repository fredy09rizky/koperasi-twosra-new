# Kontrak API — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: kontrak REST antara Worker (`apps/api`) dan frontend (`apps/web`)

## 1. Prinsip Umum

| Aspek             | Aturan                                                                                                                                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base path         | Semua endpoint di bawah `/api`. Selain itu dilayani sebagai aset statis/SPA.                                                                                                                                                                                                                                   |
| Format            | JSON UTF-8. Pengecualian: unggah file memakai `multipart/form-data`.                                                                                                                                                                                                                                           |
| Envelope sukses   | `{ "success": true, "data": <payload> }`                                                                                                                                                                                                                                                                       |
| Envelope gagal    | `{ "success": false, "code": "<ApiErrorCode>", "message": "...", "fieldErrors?": {...} }`                                                                                                                                                                                                                      |
| Status HTTP       | 200/201 sukses, 400 validasi, 401 belum login, 403 terlarang/toko tutup, 404 tidak ditemukan, 409 konflik status, 413 file terlalu besar, 415 tipe media tidak didukung, 422 validasi field, 429 rate limit, 500 internal, 502 gagal mengambil sumber eksternal, 503 dependensi belum dikonfigurasi            |
| Waktu             | Semua timestamp dikirim ISO-8601 UTC (`2026-12-12T02:17:34.000Z`). Frontend mengubah ke WIB.                                                                                                                                                                                                                   |
| Uang              | Integer rupiah penuh. Tidak ada desimal, tidak ada fee gateway.                                                                                                                                                                                                                                                |
| Idempotensi       | Aksi admin (`approve`/`reject`/`pickup`) memakai CAS `WHERE status = ...`; aksi ganda → `409`.                                                                                                                                                                                                                 |
| Autentikasi admin | Cookie `twosra_admin` (HttpOnly, Secure, SameSite=Strict) berisi JWT 1 jam.                                                                                                                                                                                                                                    |
| CSRF              | Semua `POST`/`PUT`/`PATCH`/`DELETE` wajib lolos cek `Origin`/`Referer` yang sama dengan origin request. **Tidak ada bypass header/secret**: satu-satunya pemanggil mutating adalah browser UI (cron tidak memanggil HTTP).                                                                                     |
| Rate limit        | D1 fixed-window. Lihat tabel per endpoint di §8. Respons `429` menyertakan header `Retry-After` (detik) dan `retry_after_seconds` di body.                                                                                                                                                                     |
| Cache             | Respons JSON `/api/*` memakai `Cache-Control: no-store`. Pengecualian: `/api/products` (`public, max-age=15, stale-while-revalidate=30`, bukan data pesanan), `/api/files/*` (`public, immutable`), dan `/api/image-optimize` (`public, max-age=86400, stale-while-revalidate=604800`) mengatur cache sendiri. |
| Validasi ketat    | `POST /api/orders` memakai skema `strict` termasuk objek bersarang `customer`; field asing (mis. `total` kiriman browser) ditolak `422 VALIDATION_ERROR`, bukan diabaikan. `approvePaymentSchema` juga strict.                                                                                                 |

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
- `DITOLAK`: admin menolak dengan alasan. Reservasi **tidak** dilepas — siswa boleh unggah ulang (maks. 5 kali). Nominalnya tetap dihitung sebagai pesanan aktif saat alokasi kode unik sampai `expires_at` (partial unique index hanya mencakup `MENUNGGU_PEMBAYARAN` dan `MENUNGGU_VERIFIKASI`; lihat §5). Bila siswa tidak unggah ulang sampai `expires_at` → `KEDALUWARSA`.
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

Cache: `Cache-Control: public, max-age=15, stale-while-revalidate=30` (katalog bukan data pesanan,
sehingga boleh di-cache singkat; harga & stok tetap dihitung ulang server saat checkout).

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
    "admin_wa_number": "081234567890",
    "open_time": "07:00",
    "close_time": "15:30"
  }
}
```

`open_time`/`close_time` hanya untuk teks tampilan (WIB). Keduanya **bukan** pembatas checkout dan
tidak memengaruhi slot pengambilan.

### `POST /api/orders` — buat pesanan + QRIS dinamis

Rate limit: 60 / 10 menit / IP.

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
3. Validasi payload dengan `createOrderSchema` (skema `strict` — field asing seperti `total` ditolak `422`).
4. Validasi `pickup_date` ∈ [hari ini WIB, hari ini + 7 hari] → `422`.
5. Ambil produk dari DB, hitung `subtotal` **dari DB** (harga browser tidak dipercaya).
6. Tolak `subtotal < 1000` → `400 VALIDATION_ERROR`.
7. Alokasikan **kode unik acak 1..99** sehingga `subtotal + kode` belum dipakai pesanan aktif lain (`MENUNGGU_PEMBAYARAN`, `MENUNGGU_VERIFIKASI`, dan `DITOLAK`); index unik parsial menjadi jaring terakhir untuk dua status pertama, bentrok → ulangi maks. 10×.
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

Rate limit: 120 / 10 menit / `IP + lookupToken`.

Token yang bentuknya tidak masuk akal (bukan base64url 20–64 karakter, mis. hasil fuzz/HTML)
ditolak `404 NOT_FOUND` **sebelum** rate limit dijalankan, sehingga token sampah tidak membuat
baris `rate_limit_windows`. Bentuk token berasal dari server: `lookup_token` 32 karakter,
`verification_token` 24 karakter.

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

Rate limit: 30 / 10 menit / IP. Wajib `multipart/form-data` field `proof`; content-type lain → `422 PROOF_REQUIRED`.

`Content-Length` melebihi 3 MB + margin multipart 512 KB ditolak `413 PROOF_INVALID` sebelum body diparse (hemat memori isolate).

Aturan validasi file:

- Ukuran ≤ 3 MB (`PROOF_MAX_BYTES`), MIME ∈ `image/jpeg|image/png|image/webp`, dan **magic bytes** harus cocok dengan MIME (jangan percaya header).
- Hash SHA-256 dihitung; bila hash sama dengan pesanan lain → catat ke Telegram Security (bukan penolakan otomatis).
- Simpan ke R2 dengan key `proofs/<orderId>/<timestamp>-<rand>.<ext>`.
- Maksimal 5 unggahan per pesanan (`proof_attempts`); percobaan ke-6 → `409 CONFLICT` (bukan `429`).

Transisi: `MENUNGGU_PEMBAYARAN` **atau** `DITOLAK` → `MENUNGGU_VERIFIKASI`. Status lain → `409 INVALID_ORDER_STATUS`. Pesanan yang `expires_at`-nya sudah lewat ditandai `KEDALUWARSA` + reservasi dilepas saat itu, lalu respons `409 ORDER_EXPIRED`.
Saat transisi, **satu `DB.batch()`** menjalankan set `proof_*`, `proof_attempts + 1`, `expires_at = now + 24 jam`, **dan** perpanjangan `stock_reservations.expires_at` untuk reservasi `RESERVED`, sehingga stok tidak bisa lepas di antara dua tulisan.

### `GET /api/orders/:lookupToken/proof`

Stream gambar bukti. Hanya untuk token pesanan yang benar. `Content-Type` dari metadata, `Cache-Control: private, no-store`.

Rate limit: 120 / 10 menit / `IP + lookupToken` (namespace `order-read`).

### `POST /api/orders/:lookupToken/cancel`

Hanya `MENUNGGU_PEMBAYARAN` dan belum ada bukti. → `DIBATALKAN` + release reservasi.

Rate limit: 120 / 10 menit / `IP + lookupToken` (namespace `order-read`).

### `GET /api/verify/:verificationToken`

Verifikasi publik. Tidak mengekspos nomor WA, alamat, atau token lain.
Token tidak dikenal → `404 NOT_FOUND` (frontend menampilkan "struk tidak ditemukan"), bukan
respons `valid: false` agar tidak ada beda perlakuan antara "salah token" dan "token tidak ada".
Token dengan bentuk tidak valid juga ditolak `404` sebelum rate limit (lihat `GET /api/orders/:lookupToken`).

Rate limit: 120 / 10 menit / `IP + verificationToken`.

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

Cache: `public, max-age=31536000, immutable` untuk kedua prefix.

### `GET /api/image-optimize`

Mengambil gambar eksternal yang lolos allowlist lalu meneruskannya sebagai gambar teroptimasi. Dipakai `ProductImage` (`apps/web/src/components/ui/ProductImage.tsx` + `apps/web/src/lib/image.ts`) untuk `image_url` eksternal `http(s)` di katalog, keranjang, dan tabel produk admin; bila optimizer menolak, komponen jatuh ke URL asli (`onError`). Cache respons: `public, max-age=86400`.

Query: `url` (wajib, absolut atau relatif), `width` (64–2000, default 720), `height` (64–2000, default 480), `quality` (35–90, default 72), `fit` (`cover`/`contain`/`scale-down`, default `cover`).

Rate limit: 60 / 10 menit / IP.

- Hanya `http(s)`; host localhost/IP privat (10/8, 127/8, 172.16/12, 192.168/16, 169.254/16, 100.64/10), `.local`, `.internal`, dan literal IPv6 diblokir (`400`).
- Host harus cocok dengan `IMAGE_ALLOWED_DOMAINS` (default `images.pexels.com,i.ibb.co`); daftar aktif tersedia lewat `GET /api/admin/image-policy`. Domain di luar allowlist → `403 FORBIDDEN`.
- Sumber wajib `content-type: image/*` **dan** raster `image/jpeg|image/png|image/webp`; SVG/tipe lain → `415`.
- Isi respons sumber juga wajib lolos **magic bytes** JPG/PNG/WebP; `Content-Type` dari server sumber tidak dipercaya sendirian → `415`.
- Batas ukuran sumber 5 MB (`413`), timeout fetch 8 detik, redirect tidak diikuti (`400`), gagal fetch → `502`.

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

Body `{ current_password, new_password, confirm_password }`. Validasi password kuat, lalu **invalidasi semua sesi** (hapus cookie juga) → admin wajib login ulang. Password lama salah → `422 VALIDATION_ERROR` (bukan `401`, agar frontend tidak menganggap sesi berakhir).

### `GET /api/admin/orders?status=&search=&from=&to=&page=&limit=`

Daftar pesanan dengan pagination. `status` boleh `ALL` atau salah satu `OrderStatus`.

Urutan: `created_at DESC` (terbaru dulu), **kecuali** `status=MENUNGGU_VERIFIKASI` yang memakai `created_at ASC` (antrean tertua dulu) — lihat `WORKFLOW.md` §5.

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

`override_mismatch` wajib boolean JSON asli; string `"false"` ditolak `422`.

1. Baca pesanan. Status bukan `MENUNGGU_VERIFIKASI` → `409 CONFLICT`.
2. Bila `verified_amount !== total_amount` dan `override_mismatch !== true` → `409 AMOUNT_MISMATCH` (nominal diterima vs tagihan). Pengecekan ini terjadi **sebelum** batch apa pun.
3. Satu `DB.batch()` dengan urutan yang menjadi kontrak: insert `payment_reviews` (dijaga `EXISTS orders.status='MENUNGGU_VERIFIKASI'`), CAS update order (`DIBAYAR`, `paid_at`, `reviewed_by`, `reviewed_at`, `verified_amount`), potong `products.stock`, ubah reservasi → `CONSUMED`. `results[0].meta.changes === 0` (insert review gagal) → `409 CONFLICT`; aksi ganda tidak berefek.
4. Notifikasi Telegram topic `Order`.

Catatan kegagalan langka: bila batch sudah commit tetapi potong stok melaporkan `changes !== 1`
(mis. reservasi dilepas cron tepat sebelum approve), pesanan tetap `DIBAYAR` dan sistem menulis
audit `ORDER_APPROVE_STOCK_MISMATCH` + alert Telegram topic `Security` agar admin mengoreksi stok
fisik secara manual. Respons tetap sukses karena transaksi sudah tersimpan.

Response `{ success: true, data: { ...AdminOrderDetailDto } }`.

### `POST /api/admin/orders/:id/reject`

Body `{ reason, note? }`. CAS dari `MENUNGGU_VERIFIKASI` → `DITOLAK`. Reservasi tetap `RESERVED` (menunggu unggah ulang sampai `expires_at`). Insert `payment_reviews`.

### `POST /api/admin/orders/:id/pickup`

Hanya dari `DIBAYAR` + `pickup_status='BELUM_DIAMBIL'` → `SUDAH_DIAMBIL` + `picked_up_at`. Tanpa notifikasi Telegram rutin.

### `GET /api/admin/orders/export.csv`

CSV (`text/csv`, `Content-Disposition: attachment`) berisi pesanan `DIBAYAR` saja, kolom:
`order_id,created_at,paid_at,customer_name,customer_class,wa_number,pickup_date,pickup_slot,items,subtotal,unique_code,total_amount,pickup_status`.

Query opsional `from`/`to` (format `YYYY-MM-DD`, WIB) mempersempit ekspor berdasarkan `paid_at`.
Tanpa keduanya, seluruh pesanan lunas diekspor. Tanggal mustahil (`2026-13-01`) ditolak `422`.

Item pesanan diambil per potongan 90 id (batas parameter D1), jadi ekspor tetap utuh untuk ratusan pesanan lunas.

Pengamanan CSV: nilai sel yang diawali `=`, `+`, `-`, `@`, tab, atau CR diberi awalan apostrof
(anti formula injection saat dibuka di Excel/Sheets), dan nomor WA ditulis sebagai formula teks
`="62..."` agar tidak berubah menjadi notasi ilmiah.

### `GET /api/admin/products` — semua produk (termasuk stok fisik & reservasi)

### `POST /api/admin/products` — body `productInputSchema`

### `PUT /api/admin/products/:id`

### `DELETE /api/admin/products/:id`

Guard: tolak perubahan `code`/`name`/`category`/`price` dan penghapusan bila ada reservasi aktif untuk produk itu → `409`. Tolak `stock` < jumlah reservasi aktif.

### `POST /api/admin/products/image`

`multipart/form-data` field `image`. Validasi MIME + magic bytes + ≤ 3 MB. Simpan ke R2 `products/<uuid>.<ext>`. Response `{ image_url }`.

### `GET /api/admin/settings`

`AdminSettingsDto` (termasuk `qris_payload` penuh, serta `open_time`/`close_time` jam operasional).

### `PUT /api/admin/settings`

Body `settingsUpdateSchema`. `store_open` wajib; field lain (`qris_payload`, `qris_merchant_name`, `admin_wa_number`, `store_note`) **opsional** — field yang tidak dikirim tidak diubah, jadi `{ "store_open": false }` valid untuk menutup toko tanpa menyentuh QRIS. Bila `qris_payload` dikirim/berubah, validasi dulu dengan modul QRIS (harus statis & CRC valid) → `422 QRIS_INVALID`.

`open_time`/`close_time` (opsional, `HH:MM` 24 jam, `null` untuk mengosongkan) hanya mengubah teks
jam operasional di halaman siswa; tidak membatasi checkout.

Form pengaturan hanya mengirim `qris_payload` bila kolomnya tidak kosong, agar menutup toko tidak menghapus QRIS yang sudah tersimpan. Tombol "Simpan status toko" dan "Simpan QRIS" menyimpan bagiannya masing-masing.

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
- Release **hanya** saat batal atau kedaluwarsa. Reject **tidak** melepas reservasi: `DITOLAK` menahan stok sampai `expires_at` (siswa masih boleh unggah ulang), lalu cron/lazy sweep yang melepas.
- Consume terjadi saat approve: `stock = stock - qty` + reservasi `CONSUMED`.
- Cron `*/10 * * * *` dan lazy sweep sebelum operasi stok melepas reservasi kedaluwarsa.
- Kode unik dialokasikan dengan menghitung `MENUNGGU_PEMBAYARAN` + `MENUNGGU_VERIFIKASI` + `DITOLAK` sebagai aktif (query aplikasi). Partial unique index hanya mencakup dua status pertama; perluasan predicate ke `DITOLAK` **diputuskan tidak dibuat** (tanpa migration `0003`) dan perilakunya dikunci test regresi `orders-query.test.ts`.

## 6. QRIS Dinamis

Modul: `packages/qris` (port dari [verssache/qris-dinamis](https://github.com/verssache/qris-dinamis), MIT). File utama: `src/parser.ts`, `src/validator.ts`, `src/converter.ts`, `src/qr.ts`.

- `parseQris(payload)` → struktur TLV (merchant name, city, method, CRC).
- `validateQris(payload)` → `{ valid, errors[] }` (struktur + CRC16-CCITT).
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
6. **Rate limit**: endpoint tulis/administratif per IP (`order-create`, `proof-upload`, `admin-login`, `admin-mutate`), `image-optimize` 60/10 menit per IP, dan endpoint baca per `IP:token` (`order-read`, `verify-read`). Lihat §8.
7. **Jangan bocorkan token**: `lookup_token`, `verification_token`, `qris_payload` penuh tidak boleh masuk log. Request logger me-rewrite path (`/api/orders/:lookupToken`, `/api/verify/:verificationToken`) sebelum dicatat dan menyertakan `x-request-id`; error tak tertangani mencatat path tersanitasi + `requestId` yang sama.
8. **Error seragam** untuk login gagal.
9. **Header keamanan**: `/api/*` dipasangi header dari Worker (CSP `default-src 'none'`, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS saat HTTPS); dokumen HTML & aset statis mendapat header setara dari `apps/web/public/_headers` (CSP `default-src 'self'`, tanpa CDN eksternal).
10. **Validasi environment** sebelum handler dijalankan pada setiap request `/api/*`: `JWT_SECRET` (≥32 char) wajib; `ENVIRONMENT` wajib.

## 8. Ringkasan Rate Limit

| Namespace        | Batas | Window   | Kunci                    |
| ---------------- | ----- | -------- | ------------------------ |
| `order-create`   | 60    | 10 menit | IP                       |
| `proof-upload`   | 30    | 10 menit | IP                       |
| `admin-login`    | 8     | 15 menit | IP                       |
| `order-read`     | 120   | 10 menit | IP + `lookupToken`       |
| `verify-read`    | 120   | 10 menit | IP + `verificationToken` |
| `admin-mutate`   | 240   | 10 menit | IP                       |
| `image-optimize` | 60    | 10 menit | IP                       |

Kebijakan: endpoint tulis/administratif dibatasi per IP (lebih longgar), sedangkan endpoint baca
memakai kunci `IP:token` agar siswa di balik satu NAT/Wi-Fi sekolah tidak saling mengunci. Kunci
`order-read` dipakai oleh `GET /api/orders/:lookupToken`, `POST /api/orders/:lookupToken/cancel`, dan
`GET /api/orders/:lookupToken/proof`; `POST /api/orders/:lookupToken/proof` tetap per IP
(`proof-upload`).

Respons `429`: header `Retry-After: 120` **dan** body `{ "success": false, "code": "RATE_LIMITED", "message": "...", "retry_after_seconds": 120 }`.

## 9. Notifikasi Telegram (opsional)

Bila `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` diisi:

| Event                                               | Topic      |
| --------------------------------------------------- | ---------- |
| Pesanan baru dibuat                                 | `Order`    |
| Bukti bayar diunggah                                | `Order`    |
| Admin approve/reject                                | `Order`    |
| Bukti duplikat antar pesanan                        | `Security` |
| Login admin gagal (dikirim pada setiap percobaan)   | `Security` |
| Login admin sukses, ganti password, ubah pengaturan | `Admin`    |

Notifikasi tidak pernah menggagalkan request utama (`waitUntil`, error ditelan + di-log).

Rate limit **tidak** mengirim notifikasi Telegram; sinyal `Security` hanya untuk login gagal dan bukti duplikat.
