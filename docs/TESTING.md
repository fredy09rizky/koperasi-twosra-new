# Testing & QA — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: perintah uji otomatis, cakupan test, dan checklist manual

## 1. Perintah

```bash
pnpm typecheck         # tsc --noEmit di semua paket
pnpm test              # unit test packages/qris + apps/api
pnpm lint              # ESLint 10 + typescript-eslint
pnpm format:check      # Prettier
pnpm build             # build frontend (tsc + vite build)
```

**CI otomatis sudah aktif** di `.github/workflows/ci.yml` untuk push ke `main` dan pull request:
pnpm 12.4.2, Node 22.12, `pnpm install --frozen-lockfile`, lalu `pnpm typecheck`, `pnpm test`,
`pnpm lint`, `pnpm format:check`, dan `pnpm build`. Jalankan gate yang sama di lokal sebelum push
agar CI bukan tempat pertama kegagalan ditemukan. Smoke test E2E tetap manual karena memerlukan
Worker + D1 lokal yang berjalan.

Menjalankan sebagian:

```bash
pnpm test:qris
pnpm test:api
pnpm --filter @koperasi/qris test
pnpm --filter @koperasi/api test -- -t "unique"
```

### Smoke test end-to-end

`scripts/e2e-smoke.mjs` menjalankan alur nyata terhadap Worker yang sedang berjalan
(health → login admin → validasi & simpan QRIS → buat pesanan → unggah bukti → approve →
verifikasi publik → tandai diambil), termasuk uji negatif CSRF, akses bukti publik, dan
approve ganda.

```bash
# terminal 1
pnpm dev

# terminal 2
node scripts/e2e-smoke.mjs --user admin --password "PasswordKuat123"
```

Script membuat QRIS statis sintetis sendiri (tidak butuh QRIS merchant asli) dan mengunggah
`apps/web/public/images/logo-img.png` sebagai bukti. Ini **hanya untuk development**: pesanan uji
dibuat nyata di database lokal.

Akun admin bisa dibuat tanpa menulis password di argumen: `node scripts/create-admin.mjs admin`
membaca password dari prompt TTY (tanpa echo), stdin, atau env `KOPERASI_ADMIN_PASSWORD`, sehingga
tidak tersimpan di shell history.

## 2. Cakupan Test Otomatis

Saat ini ada **133 test**: 117 di `apps/api` dan 16 di `packages/qris`. `apps/web` belum punya unit
test (skrip `test`-nya memakai `--passWithNoTests`). Test berjalan sebagai Vitest murni
(`vitest run`) tanpa miniflare/workerd; beberapa route diuji lewat `app.fetch` dengan D1 palsu.

### `packages/qris`

| File                | Yang diuji                                                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `test/qris.test.ts` | CRC16-CCITT vektor uji, parse TLV, validasi struktur + CRC, konversi static→dynamic (tag 01 = 12, tag 54 = nominal, CRC valid), penolakan payload dinamis, render SVG QR |

### `apps/api`

| File                           | Yang diuji                                                                                                                                                                                      |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crypto.test.ts`               | hash & verifikasi PBKDF2, SHA-256, token acak, `randomInt`, masking rahasia                                                                                                                     |
| `format.test.ts`               | Rupiah, Rupiah ringkas, tanggal WIB, aritmetika tanggal, jam operasional (`07:00` → `07.00`), normalisasi/validasi/masking nomor WA dan nama                                                    |
| `unique-amount.test.ts`        | alokasi kode unik (anti-tabrakan), deteksi bentrok index `total_amount`                                                                                                                         |
| `pricing.test.ts`              | subtotal dari harga DB dan total minimum                                                                                                                                                        |
| `magic-bytes.test.ts`          | deteksi JPG/PNG/WebP dan kecocokan MIME yang diklaim                                                                                                                                            |
| `csv.test.ts`                  | BOM, delimiter `;`, escaping RFC-4180, nomor WA sebagai formula teks, nama file                                                                                                                 |
| `time.test.ts` / `ids.test.ts` | timestamp SQLite→ISO, batas hari WIB, pola ID pesanan, token acak                                                                                                                               |
| `stats.test.ts`                | rentang statistik WIB dan pelengkapan seri tanggal                                                                                                                                              |
| `settings-update.test.ts`      | `settingsUpdateSchema` (QRIS & jam operasional opsional) dan patch pengaturan yang hanya menulis kolom terkirim                                                                                 |
| `settings-security.test.ts`    | validasi env, sanitasi token di path log, validasi QRIS statis/dinamis                                                                                                                          |
| `security.test.ts`             | kebijakan image-optimizer (SSRF/allowlist), sanitasi kunci file, validasi tanggal kalender, placeholder `JWT_SECRET` di production, bentuk token pesanan, skema bersarang strict                |
| `maintenance.test.ts`          | rate limit D1 (keputusan) dan laporan cron cleanup                                                                                                                                              |
| `order-dto.test.ts`            | `can_upload_proof`/`can_cancel`, riwayat status, `proof_url` admin                                                                                                                              |
| `order-payment.test.ts`        | route `GET /api/orders/:token` + instruksi QRIS (dengan D1 palsu)                                                                                                                               |
| `http.test.ts`                 | wiring Hono: health, CSRF 403, 401 admin, 404, env invalid + header keamanan                                                                                                                    |
| `app-routes.test.ts`           | peta 35 rute kontrak terdaftar                                                                                                                                                                  |
| `orders-query.test.ts`         | pemecahan query `IN` per 90 id (ekspor CSV > 100 pesanan), `getUsedActiveTotals` memasukkan `DITOLAK`, escape wildcard `LIKE`, dan filter rentang ekspor CSV                                    |
| `admin-orders.test.ts`         | kontrak urutan batch approve (review → CAS → potong stok → konsumsi reservasi), aksi ganda `409`, alert saat potong stok gagal, reject tanpa melepas reservasi, pickup CAS, guard SQL reservasi |
| `image-optimizer.test.ts`      | `/api/image-optimize`: magic bytes isi gambar, penolakan SVG, redirect manual, allowlist domain                                                                                                 |

Jadi **route HTTP sekarang tercakup** lewat `app.fetch` dengan D1 palsu (`test-fixtures.ts`), dan
kontrak batch approve/reject/pickup sudah dikunci test. Yang **belum** tercakup otomatis: D1 nyata,
R2, pembuatan pesanan + reservasi stok end-to-end, unggah bukti end-to-end, dan browser. Itu
diverifikasi lewat checklist manual §4–§6 dan `scripts/e2e-smoke.mjs`.

## 3. Mengapa Tanpa `@cloudflare/vitest-pool-workers`

`@cloudflare/vitest-pool-workers` 0.23 mewajibkan Vitest 4.x (`^4.1.0`), sedangkan proyek memakai
Vitest 5.x. Menambahkan pool-workers berarti menurunkan Vitest dan menambah miniflare/workerd. Untuk
proyek seukuran ini, unit test murni + checklist manual memberi hasil lebih baik per biaya. CI
menjalankan gate yang sama dan tetap cepat karena test berupa Vitest murni. Bila suatu saat perlu
integrasi D1, tambahkan pool-workers **dan** vitest 4 khusus paket `apps/api`.

## 4. Checklist Manual — Alur Siswa

Persiapan: `pnpm dev`, database lokal sudah di-migrate & di-seed, QRIS sudah diisi di pengaturan.

- [ ] katalog tampil, stok tersedia benar (bandingkan dengan stok fisik − reservasi)
- [ ] gambar produk eksternal tampil lewat `/api/image-optimize` (cek Network); bila domain ditolak, URL asli tetap tampil
- [ ] cari produk, filter kategori, urutkan harga berfungsi
- [ ] tambah ke keranjang, ubah qty, hapus item, keranjang bertahan setelah refresh
- [ ] keranjang menolak jenis barang ke-6 dan qty > 20
- [ ] checkout: nama < 2 karakter, kelas kosong, WA salah, tanggal lampau, tanggal > 7 hari
      semuanya menampilkan error inline (bukan alert browser)
- [ ] checkout valid → halaman pesanan menampilkan QR, nominal, kode unik, hitung mundur
- [ ] kirim field asing `total` dari devtools → `422 VALIDATION_ERROR`
- [ ] hitung mundur berhenti di 00:00 saat `expires_at` lewat (tidak menjadi negatif)
- [ ] nominal di QR + rincian = `subtotal + unique_code`
- [ ] unggah file > 3 MB ditolak dengan pesan jelas
- [ ] unggah tanpa content-type `multipart/form-data` → `422 PROOF_REQUIRED`
- [ ] unggah file `.txt` yang di-rename jadi `.jpg` ditolak (magic bytes)
- [ ] unggah bukti valid → status `MENUNGGU_VERIFIKASI`, hitung mundur berubah ke 24 jam
- [ ] bukti **tidak** bisa diganti saat `MENUNGGU_VERIFIKASI` (server menolak `409 INVALID_ORDER_STATUS`);
      tombol unggah ulang hanya muncul pada `DITOLAK`/sebelum bukti ada
- [ ] batal pesanan sebelum bukti → `DIBATALKAN`, stok kembali
- [ ] tombol batal hanya muncul saat `can_cancel` (status `MENUNGGU_PEMBAYARAN` dan belum ada bukti)
- [ ] biarkan pesanan lewat `expires_at` (ubah manual di DB) → cron/lazy sweep → `KEDALUWARSA`, stok kembali
- [ ] setelah admin approve → halaman berubah `DIBAYAR` (polling 20 detik), suara sukses, PDF bisa diunduh
- [ ] setelah admin reject → alasan tampil, form unggah ulang tersedia
- [ ] verifikasi publik lewat token menampilkan data benar dan **tidak** menampilkan nomor WA
- [ ] token salah → pesan ramah, bukan halaman error mentah
- [ ] seluruh alur di viewport 360px tanpa scroll horizontal

## 5. Checklist Manual — Alur Admin

- [ ] login salah → pesan seragam, tidak membocorkan username
- [ ] login sukses → dashboard tampil
- [ ] login di browser kedua → sesi pertama ditendang dengan pesan jelas
- [ ] daftar pesanan: filter status, cari nama/kode, filter tanggal, pagination konsisten
- [ ] detail pesanan menampilkan bukti (zoom), rincian item, total, kode unik
- [ ] approve dengan nominal = total → sukses, stok berkurang, status `DIBAYAR`
- [ ] approve dengan nominal berbeda → ditolak sampai override dicentang
- [ ] approve dua kali (dua tab) → yang kedua `409`, stok **tidak** berkurang dua kali
- [ ] approve dengan `override_mismatch` berupa string `"false"` → `422` (wajib boolean JSON)
- [ ] reject tanpa alasan → validasi; reject dengan alasan → `DITOLAK` + tercatat di riwayat
- [ ] tandai `SUDAH_DIAMBIL` → tidak bisa dikembalikan dari UI
- [ ] CRUD produk: tambah, ubah, hapus, unggah gambar
- [ ] ubah harga produk yang punya reservasi aktif → ditolak `409`
- [ ] statistik: angka hanya dari pesanan `DIBAYAR`; bandingkan manual dengan data
- [ ] ekspor CSV terbuka rapi di Excel (BOM, delimiter `;`, nomor WA tidak jadi notasi ilmiah)
- [ ] laporan PDF memuat semua halaman rentang terpilih; rentang > 50 halaman ditolak dengan pesan, bukan PDF parsial
- [ ] pengaturan: buka/tutup toko berpengaruh ke checkout baru (pesanan lama tetap lanjut)
- [ ] simpan pengaturan saat kolom QRIS dikosongkan → status toko berubah, `qris_payload` lama tidak ikut terhapus
- [ ] validasi QRIS: string valid menampilkan nama merchant + pratinjau QR; string dinamis ditolak
- [ ] ganti password: password lemah ditolak; sukses → semua sesi berakhir, wajib login ulang
- [ ] ganti password dengan password lama salah → `422`, sesi tetap aktif (tidak logout otomatis)
- [ ] semua halaman admin responsif (sidebar → drawer di mobile, tabel → kartu)

## 6. Checklist Manual — Keamanan & Edge Case

- [ ] kirim `POST /api/orders` tanpa header `Origin` dari curl → ditolak CSRF
- [ ] kirim `total` palsu dari browser (devtools) → `422 VALIDATION_ERROR` (field asing ditolak)
- [ ] akses `GET /api/files/proofs/...` → 404 (bukti tidak publik)
- [ ] akses bukti milik pesanan lain dengan token sendiri → 404/403
- [ ] login gagal 9× → rate limit 429 dengan `retry_after_seconds`
- [ ] respons 429 memuat header `Retry-After` (detik) selain `retry_after_seconds` di body
- [ ] checkout 61× dalam 10 menit → rate limit
- [ ] unggah bukti 31× dalam 10 menit → rate limit
- [ ] buka status dua pesanan berbeda dari satu IP → tidak saling mengunci (kunci `IP + token`)
- [ ] `GET /api/admin/orders` tanpa cookie → 401
- [ ] cookie admin yang `sid`-nya sudah diganti → 401 `SESSION_REPLACED`
- [ ] unggah bukti 6× pada pesanan yang sama → ditolak
- [ ] dua pesanan `MENUNGGU_*` dengan total sama tidak bisa aktif bersamaan (index unik); `DITOLAK` dijaga query aplikasi
- [ ] filter tanggal mustahil (`2026-13-01`, `2026-02-30`) di daftar pesanan → `422`, bukan `500`
- [ ] pencarian admin dengan `%` atau `_` tidak mencocokkan seluruh tabel
- [ ] token pesanan berbentuk sampah (mis. `<script>`) → `404` tanpa menulis baris rate limit baru
- [ ] ekspor CSV dengan `from`/`to` memuat hanya pesanan lunas pada rentang itu; tanpa filter memuat semua
- [ ] `GET /api/products` mengembalikan `Cache-Control: public, max-age=15`
- [ ] header keamanan ada di respons API: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`
- [ ] header keamanan dokumen HTML (`_headers`) memuat CSP `default-src 'self'` dan `X-Frame-Options: DENY`
- [ ] buka halaman publik tanpa sesi → tidak memicu `GET /api/admin/session` (kueri sesi hanya aktif di `/admin`)
- [ ] `grep -ri "pakasir\|gateway_" apps packages scripts migrations` → kosong
- [ ] jam operasional yang diubah di Pengaturan tampil di footer & hero katalog; teks kosong menyembunyikan barisnya
- [ ] tombol "Simpan status toko" tetap berhasil walau string QRIS di kartu sebelah belum valid

## 7. Matriks Regresi (fitur v1 → v2)

| Fitur v1                   | Status v2     | Catatan                                    |
| -------------------------- | ------------- | ------------------------------------------ |
| katalog + stok tersedia    | dipertahankan | ditambah pencarian/urut                    |
| keranjang localStorage     | dipertahankan | key baru `koperasi_cart_v2`                |
| validasi identitas pemesan | dipertahankan | nama maks 40, aturan WA diperbarui         |
| slot & tanggal pengambilan | dipertahankan | slot disederhanakan, maks 7 hari           |
| QRIS pembayaran            | **diganti**   | QRIS dinamis buatan sendiri, bukan gateway |
| polling payment            | **dihapus**   | diganti refresh status pesanan             |
| recovery window            | **dihapus**   | cukup `expires_at` + halaman status        |
| summary sukses + PDF       | dipertahankan | struk baru dengan kode unik                |
| verifikasi publik          | dipertahankan | route baru `/verifikasi/:token`            |
| pickup satu arah           | dipertahankan | —                                          |
| admin login single-session | dipertahankan | PBKDF2 menggantikan bcrypt                 |
| CRUD produk + upload       | dipertahankan | + guard reservasi                          |
| statistik & grafik         | dipertahankan | hanya `DIBAYAR`, tanpa fee                 |
| ekspor CSV/PDF             | dipertahankan | CSV ramah Excel                            |
| pengaturan buka/tutup      | dipertahankan | + string QRIS, foto QRIS, jam operasional  |
| notifikasi Telegram        | dipertahankan | topik sama, event disesuaikan              |
| optimasi gambar eksternal  | dipertahankan | allowlist domain                           |
| efek suara                 | dipertahankan | dengan toggle mute                         |

## 8. Catatan Versi Tooling

| Paket                | Versi      | Alasan                                                                        |
| -------------------- | ---------- | ----------------------------------------------------------------------------- |
| TypeScript           | 6.0.x      | `typescript-eslint` 8.x (terbaru) belum mendukung TS 7                        |
| Vitest               | 5.x        | test murni; pool-workers belum mendukung v5                                   |
| Vite                 | 8.x        | terbaru, memakai Rolldown                                                     |
| Tailwind CSS         | 4.3.x      | CSS-first `@theme`, plugin Vite resmi                                         |
| wrangler             | 4.x        | mendukung `compatibility_date` 2026-12-11                                     |
| `compatibility_date` | 2026-12-11 | tanggal runtime terbaru yang didukung wrangler (tanggal UTC saat repo dibuat) |

Jika menaikkan salah satu versi, jalankan `pnpm typecheck && pnpm test && pnpm build` dan uji alur
checkout manual sebelum menaikkan `compatibility_date`.
