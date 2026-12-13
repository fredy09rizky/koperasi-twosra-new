# Keamanan — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: model ancaman, kontrol keamanan, dan cara melaporkan masalah

## 1. Model Ancaman yang Relevan

Sistem ini menangani uang siswa di lingkungan sekolah. Ancaman nyatanya bukan APT, melainkan:

1. **Siswa mengubah data di browser** untuk membayar lebih murah (harga, total, diskon palsu).
2. **Siswa mengunggah bukti palsu** — screenshot milik orang lain, bukti lama, atau hasil edit.
3. **Siswa membuka data orang lain** — pesanan, nomor WA, bukti bayar.
4. **Admin sesi dicuri/dipakai bersama** di komputer lab.
5. **Spam/brute force** pada login dan checkout.
6. **Berkas berbahaya** disamarkan sebagai gambar bukti bayar.
7. **Kesalahan operasional**: approve ganda, tolak pesanan yang sudah lunas, stok jadi minus.

Kontrol di bawah dipilih untuk ancaman itu, bukan untuk ancaman tingkat enterprise.

## 2. Kontrol yang Diterapkan

### Otoritas data di server

- `subtotal`, `unique_code`, `total_amount` selalu dihitung ulang dari D1.
- Payload total dari browser tidak dipakai untuk data final; selisih ditolak.
- Statistik & ekspor hanya membaca pesanan `DIBAYAR`.

### Stok

- Reservasi stok memakai guard SQL: `INSERT ... SELECT` hanya jalan bila
  `products.stock − Σ reservasi RESERVED yang belum expired >= qty`, sehingga dua checkout
  bersamaan tidak bisa menjual unit yang sama.
- Semua transisi status admin memakai compare-and-set; aksi ganda tidak berefek ganda.
- Bila batch approve sudah commit tetapi potong stok gagal (mis. reservasi dilepas cron tepat
  sebelum approve), sistem menulis audit `ORDER_APPROVE_STOCK_MISMATCH` + alert Telegram
  topic `Security`; koreksi stok fisik tetap manual.

### Bukti pembayaran

- Disimpan di R2 dengan prefix `proofs/` yang **tidak pernah** disajikan route publik.
- Diakses hanya lewat `GET /api/orders/:lookupToken/proof` (token rahasia) atau route admin.
- Validasi berlapis: batas ukuran 3 MB, MIME whitelist, **magic bytes**, hash SHA-256.
- Maksimal 5 unggahan per pesanan.
- Hash duplikat antar pesanan memicu sinyal Telegram Security.
- Objek bukti **tidak** dihapus otomatis oleh cron; atur R2 Object Lifecycle untuk retensi
  (diputuskan: 180 hari; perintah `wrangler r2 bucket lifecycle add` ada di
  [`DEPLOY.md`](DEPLOY.md) §10).

### Sesi admin

- Password disimpan sebagai PBKDF2-SHA256 (100.000 iterasi, salt 16 byte, WebCrypto).
- JWT 1 jam di cookie `HttpOnly`, `Secure`, `SameSite=Strict`.
- `JWT_SECRET` wajib ≥ 32 karakter **dan** ditolak bila masih berisi nilai contoh
  (`.dev.vars.example`) ketika `ENVIRONMENT=production`.
- Token membawa `sid` yang harus sama dengan `admin_users.active_session_id` (single session).
- Login baru mengganti `sid`; sesi lama menerima `401 SESSION_REPLACED`.
- Ganti password mengakhiri semua sesi dan menghapus cookie.
- Login gagal memakai pesan seragam.

### Permukaan HTTP

- CSRF: semua `POST/PUT/DELETE` wajib punya `Origin`/`Referer` yang sah. Tidak ada bypass header —
  cron berjalan lewat scheduler Worker, bukan HTTP.
- Rate limit berbasis D1 fixed window: endpoint tulis/administratif per IP (buat pesanan 60/10 menit,
  unggah bukti 30/10 menit, login 8/15 menit); endpoint baca per **IP + token pesanan**
  (120/10 menit) agar siswa di balik NAT sekolah tidak saling mengunci.
  Respons `429` menyertakan header `Retry-After` + `retry_after_seconds`.
- Respons JSON `/api/*` diberi `Cache-Control: no-store` (kecuali katalog `/api/products`
  `public, max-age=15` yang bukan data pesanan, serta aset `/api/files/*` dan
  `/api/image-optimize` yang mengatur cache sendiri).
- Token pesanan/verifikasi dengan bentuk tidak valid ditolak `404` sebelum rate limit, sehingga
  penyerang tidak bisa menulis baris `rate_limit_windows` tanpa batas memakai token sampah
  (tanpa menambah bypass atau mengubah kunci/limit).
- Header: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`.
  `/api/*` mendapat CSP ketat dari Worker; **dokumen HTML & aset statis** mendapat CSP +
  `X-Frame-Options` + HSTS dari `apps/web/public/_headers` (diverifikasi lewat `curl -I`).
- Error 500 tidak membocorkan stack trace ke klien; detail hanya di log.
- Log request memakai path tersanitasi (`/api/orders/:lookupToken`) dan `x-request-id`.

### Token & log

- `lookup_token` dan `verification_token` adalah nilai acak berentropi tinggi; tidak bisa ditebak.
- Bentuk token divalidasi (`^[A-Za-z0-9_-]{20,64}$`) sebelum query DB dan sebelum rate limit.
- Token dimask saat masuk log (rewrite path di `middleware/request-logger.ts`); helper
  `maskSecret` tersedia untuk kebutuhan masking lain dan tidak menampilkan nilai penuh.
- Nomor WA tidak pernah dikembalikan oleh endpoint verifikasi publik.

### Unggahan lain

- Gambar produk & foto QRIS: MIME + magic bytes + batas ukuran (3 MB / 1 MB).
- Unggahan gambar produk/QRIS menolak `Content-Length` yang jelas melebihi batas **sebelum**
  body multipart diparse (hemat memori isolate), sama seperti unggah bukti bayar.
- `/api/image-optimize`: allowlist domain, `redirect: 'manual'`, blokir host lokal/IP privat,
  wajib `content-type` gambar raster (JPG/PNG/WebP — SVG ditolak), **magic bytes** isi gambar
  diverifikasi sebelum diteruskan (header sumber tidak dipercaya), batas ukuran respons 5 MB.

### Ekspor data

- CSV memakai BOM UTF-8 + delimiter `;` yang ramah Excel; sel yang diawali `=`, `+`, `-`, `@`,
  tab, atau CR diberi awalan apostrof agar tidak dieksekusi sebagai formula (CSV formula injection).

### Batasan yang Diketahui (menunggu keputusan)

- Rate limit endpoint tulis masih per IP; di jaringan sekolah satu NAT, kuota checkout dibagi
  bersama (60/10 menit) dan prefix IPv6 bisa dirotasi. Endpoint baca sudah memakai kunci
  IP+token sehingga antrean baca tidak saling mengunci.
- Belum ada lockout per akun admin; brute force terdistribusi hanya tertahan rate limit per IP.

## 3. Yang Sengaja Tidak Dilakukan

- **Tidak ada 2FA** untuk admin. Untuk satu akun koperasi sekolah, password kuat + single session
  dinilai cukup; 2FA bisa ditambahkan nanti tanpa mengubah model data.
- **Tidak ada enkripsi data at-rest khusus** — D1 & R2 sudah terenkripsi di sisi Cloudflare.
- **Tidak ada audit forensik per-request** penuh; hanya `audit_logs` untuk aksi admin penting.
- **Tidak ada refund otomatis**; keputusan refund adalah kebijakan manusia.
- **Tidak ada pembersihan objek bukti dari kode aplikasi**; retensi diatur lewat R2 Object
  Lifecycle (180 hari, lihat `DEPLOY.md` §10).

## 4. Checklist Sebelum Go-Live

- [ ] `JWT_SECRET` acak ≥ 32 karakter, disimpan sebagai secret (bukan `vars`)
- [ ] akun admin dibuat lewat `scripts/create-admin.mjs`, password kuat (bukan default)
- [ ] `apps/web/public/_headers` ikut ter-build dan `curl -I https://<domain>/` menampilkan CSP
      serta `X-Frame-Options: DENY`
- [ ] bucket R2 tidak dibuat publik
- [ ] `ENVIRONMENT=production`
- [ ] secret v1 (`PAKASIR_*`) sudah dihapus dari Cloudflare
- [ ] CORS tidak dikonfigurasi (UI & API satu origin); jangan memisahkan frontend ke domain lain
- [ ] lifecycle R2 `proofs/` 180 hari sudah dipasang
      (`wrangler r2 bucket lifecycle add koperasi-media proofs-180d "proofs/" --expire-days 180`)
- [ ] CI GitHub Actions (`.github/workflows/ci.yml`) hijau pada commit yang di-deploy
- [ ] seluruh item checklist keamanan di [`docs/TESTING.md`](docs/TESTING.md) §6 lulus
- [ ] backup D1 awal dibuat

## 5. Melaporkan Masalah

Laporkan ke pengurus koperasi / maintainer repo secara privat (jangan buka issue publik untuk
kerentanan yang bisa dieksploitasi). Sertakan: langkah reproduksi, dampak, dan versi commit.
Target respons internal: 7 hari kerja.
