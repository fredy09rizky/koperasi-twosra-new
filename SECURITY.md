# Keamanan — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-12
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

- Reservasi stok memakai guard SQL (`WHERE available_stock >= qty`) sehingga dua checkout
  bersamaan tidak bisa menjual unit yang sama.
- Semua transisi status admin memakai compare-and-set; aksi ganda tidak berefek ganda.

### Bukti pembayaran

- Disimpan di R2 dengan prefix `proofs/` yang **tidak pernah** disajikan route publik.
- Diakses hanya lewat `GET /api/orders/:lookupToken/proof` (token rahasia) atau route admin.
- Validasi berlapis: batas ukuran 3 MB, MIME whitelist, **magic bytes**, hash SHA-256.
- Maksimal 5 unggahan per pesanan.
- Hash duplikat antar pesanan memicu sinyal Telegram Security.
- Objek bukti **tidak** dihapus otomatis oleh cron; atur R2 Object Lifecycle untuk retensi
  (lihat [`DEPLOY.md`](DEPLOY.md) §10) — kebijakan retensi masih menunggu keputusan pengurus.

### Sesi admin

- Password disimpan sebagai PBKDF2-SHA256 (100.000 iterasi, salt 16 byte, WebCrypto).
- JWT 1 jam di cookie `HttpOnly`, `Secure`, `SameSite=Strict`.
- Token membawa `sid` yang harus sama dengan `admin_users.active_session_id` (single session).
- Login baru mengganti `sid`; sesi lama menerima `401 SESSION_REPLACED`.
- Ganti password mengakhiri semua sesi dan menghapus cookie.
- Login gagal memakai pesan seragam.

### Permukaan HTTP

- CSRF: semua `POST/PUT/DELETE` wajib punya `Origin`/`Referer` yang sah, atau `x-internal-key`
  yang cocok dengan `INTERNAL_WEBHOOK_KEY` (dibandingkan constant-time; kosongkan secret bila tidak
  ada pemanggil server-to-server).
- Rate limit per IP (D1 fixed window): login 8/15 menit, buat pesanan 10/10 menit,
  unggah bukti 8/10 menit. Respons `429` menyertakan header `Retry-After` + `retry_after_seconds`.
- Respons JSON `/api/*` diberi `Cache-Control: no-store` (kecuali aset `/api/files/*` dan
  `/api/image-optimize` yang mengatur cache sendiri).
- Header: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`.
  `/api/*` mendapat CSP ketat dari Worker; **dokumen HTML & aset statis** mendapat CSP +
  `X-Frame-Options` + HSTS dari `apps/web/public/_headers` (diverifikasi lewat `curl -I`).
- Error 500 tidak membocorkan stack trace ke klien; detail hanya di log.
- Log request memakai path tersanitasi (`/api/orders/:lookupToken`) dan `x-request-id`.

### Token & log

- `lookup_token` dan `verification_token` adalah nilai acak berentropi tinggi; tidak bisa ditebak.
- Token dimask saat masuk log (rewrite path di `middleware/request-logger.ts`); helper
  `maskSecret` tersedia untuk kebutuhan masking lain dan tidak menampilkan nilai penuh.
- Nomor WA tidak pernah dikembalikan oleh endpoint verifikasi publik.

### Unggahan lain

- Gambar produk & foto QRIS: MIME + magic bytes + batas ukuran (3 MB / 1 MB).
- `/api/image-optimize`: allowlist domain, `redirect: 'manual'`, blokir host lokal/IP privat,
  wajib `content-type` gambar raster (JPG/PNG/WebP — SVG ditolak), batas ukuran respons 5 MB.

### Batasan yang Diketahui (menunggu keputusan)

- Rate limit memakai kunci per IP. Di jaringan sekolah yang memakai satu NAT, banyak siswa berbagi
  satu kuota; sebaliknya prefix IPv6 bisa dirotasi. Peningkatan kebijakan limit (mis. kunci per
  token pesanan + ceiling per IP) belum diputuskan.
- Belum ada lockout per akun admin; brute force terdistribusi hanya tertahan rate limit per IP.
- `x-internal-key` adalah jalur bypass CSRF yang saat ini tidak dipakai route mana pun.

## 3. Yang Sengaja Tidak Dilakukan

- **Tidak ada 2FA** untuk admin. Untuk satu akun koperasi sekolah, password kuat + single session
  dinilai cukup; 2FA bisa ditambahkan nanti tanpa mengubah model data.
- **Tidak ada enkripsi data at-rest khusus** — D1 & R2 sudah terenkripsi di sisi Cloudflare.
- **Tidak ada audit forensik per-request** penuh; hanya `audit_logs` untuk aksi admin penting.
- **Tidak ada refund otomatis**; keputusan refund adalah kebijakan manusia.
- **Tidak ada pembersihan otomatis objek bukti di R2**; gunakan Object Lifecycle.

## 4. Checklist Sebelum Go-Live

- [ ] `JWT_SECRET` acak ≥ 32 karakter, disimpan sebagai secret (bukan `vars`)
- [ ] akun admin dibuat lewat `scripts/create-admin.mjs`, password kuat (bukan default)
- [ ] `apps/web/public/_headers` ikut ter-build dan `curl -I https://<domain>/` menampilkan CSP
      serta `X-Frame-Options: DENY`
- [ ] bucket R2 tidak dibuat publik
- [ ] `ENVIRONMENT=production`
- [ ] secret v1 (`PAKASIR_*`) sudah dihapus dari Cloudflare
- [ ] CORS tidak dikonfigurasi (UI & API satu origin); jangan memisahkan frontend ke domain lain
- [ ] lifecycle R2 untuk bukti bayar sudah diputuskan/diatur
- [ ] seluruh item checklist keamanan di [`docs/TESTING.md`](docs/TESTING.md) §6 lulus
- [ ] backup D1 awal dibuat

## 5. Melaporkan Masalah

Laporkan ke pengurus koperasi / maintainer repo secara privat (jangan buka issue publik untuk
kerentanan yang bisa dieksploitasi). Sertakan: langkah reproduksi, dampak, dan versi commit.
Target respons internal: 7 hari kerja.
