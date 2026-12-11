# Testing & QA — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-12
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

Proyek ini **tidak memakai CI otomatis**. Semua pengecekan di atas dijalankan manual
sebelum commit/push dan sekali lagi sebelum `pnpm deploy`. Alasannya: repo dikelola satu tim
kecil, dan pengecekan lokal (ditambah smoke test E2E) sudah menangkap masalah yang sama tanpa
menambah waktu tunggu di setiap push. Kalau suatu saat butuh otomatisasi, kontraknya jelas:
`pnpm typecheck && pnpm test && pnpm lint && pnpm build` harus lulus di lingkungan bersih
dengan `pnpm install --frozen-lockfile`.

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

## 2. Cakupan Test Otomatis

Test dibuat **murni unit test** (tanpa miniflare/D1) supaya cepat dan stabil di CI. Yang diuji
adalah logika yang paling mudah salah, bukan seluruh HTTP stack.

### `packages/qris`

| File                | Yang diuji                                                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `test/qris.test.ts` | CRC16-CCITT vektor uji, parse TLV, validasi struktur + CRC, konversi static→dynamic (tag 01 = 12, tag 54 = nominal, CRC valid), penolakan payload dinamis, render SVG QR |

### `apps/api`

| File             | Yang diuji                                                                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/*.test.ts` | alokasi kode unik (anti-tabrakan), hash & verifikasi password PBKDF2, magic bytes gambar, pemetaan rentang tanggal WIB, escaping CSV, util format/ID |

Yang **tidak** tercakup unit test: query D1, route HTTP, alur upload R2. Itu diverifikasi lewat
checklist manual §4–§6.

## 3. Mengapa Tanpa `@cloudflare/vitest-pool-workers`

`@cloudflare/vitest-pool-workers` 0.23 mewajibkan Vitest 4.x, sedangkan proyek memakai Vitest 5.x.
Menambahkan pool-workers berarti menurunkan Vitest dan menambah miniflare/workerd ke CI. Untuk
proyek seukuran ini, unit test murni + checklist manual memberi hasil lebih baik per biaya. Bila
suatu saat perlu integrasi D1, tambahkan pool-workers **dan** vitest 4 khusus paket `apps/api`.

## 4. Checklist Manual — Alur Siswa

Persiapan: `pnpm dev`, database lokal sudah di-migrate & di-seed, QRIS sudah diisi di pengaturan.

- [ ] katalog tampil, stok tersedia benar (bandingkan dengan stok fisik − reservasi)
- [ ] cari produk, filter kategori, urutkan harga berfungsi
- [ ] tambah ke keranjang, ubah qty, hapus item, keranjang bertahan setelah refresh
- [ ] keranjang menolak jenis barang ke-6 dan qty > 20
- [ ] checkout: nama < 2 karakter, kelas kosong, WA salah, tanggal lampau, tanggal > 7 hari
      semuanya menampilkan error inline (bukan alert browser)
- [ ] checkout valid → halaman pesanan menampilkan QR, nominal, kode unik, hitung mundur
- [ ] nominal di QR + rincian = `subtotal + unique_code`
- [ ] unggah file > 3 MB ditolak dengan pesan jelas
- [ ] unggah file `.txt` yang di-rename jadi `.jpg` ditolak (magic bytes)
- [ ] unggah bukti valid → status `MENUNGGU_VERIFIKASI`, hitung mundur berubah ke 24 jam
- [ ] unggah ulang bukti saat `MENUNGGU_VERIFIKASI` mengikuti aturan
- [ ] batal pesanan sebelum bukti → `DIBATALKAN`, stok kembali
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
- [ ] reject tanpa alasan → validasi; reject dengan alasan → `DITOLAK` + tercatat di riwayat
- [ ] tandai `SUDAH_DIAMBIL` → tidak bisa dikembalikan dari UI
- [ ] CRUD produk: tambah, ubah, hapus, unggah gambar
- [ ] ubah harga produk yang punya reservasi aktif → ditolak `409`
- [ ] statistik: angka hanya dari pesanan `DIBAYAR`; bandingkan manual dengan data
- [ ] ekspor CSV terbuka rapi di Excel (BOM, delimiter `;`, nomor WA tidak jadi notasi ilmiah)
- [ ] pengaturan: buka/tutup toko berpengaruh ke checkout baru (pesanan lama tetap lanjut)
- [ ] validasi QRIS: string valid menampilkan nama merchant + pratinjau QR; string dinamis ditolak
- [ ] ganti password: password lemah ditolak; sukses → semua sesi berakhir, wajib login ulang
- [ ] semua halaman admin responsif (sidebar → drawer di mobile, tabel → kartu)

## 6. Checklist Manual — Keamanan & Edge Case

- [ ] kirim `POST /api/orders` tanpa header `Origin` dari curl → ditolak CSRF
- [ ] kirim `total` palsu dari browser (devtools) → server tetap memakai hitungannya sendiri
- [ ] akses `GET /api/files/proofs/...` → 404 (bukti tidak publik)
- [ ] akses bukti milik pesanan lain dengan token sendiri → 404/403
- [ ] login gagal 9× → rate limit 429 dengan `retry_after_seconds`
- [ ] checkout 11× dalam 10 menit → rate limit
- [ ] `GET /api/admin/orders` tanpa cookie → 401
- [ ] cookie admin yang `sid`-nya sudah diganti → 401 `SESSION_REPLACED`
- [ ] unggah bukti 6× pada pesanan yang sama → ditolak
- [ ] dua pesanan dengan total sama tidak bisa aktif bersamaan (index unik)
- [ ] header keamanan ada di respons API: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`
- [ ] `grep -ri "pakasir\|gateway_" apps packages scripts migrations` → kosong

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
| pengaturan buka/tutup      | dipertahankan | + string QRIS & foto QRIS                  |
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
