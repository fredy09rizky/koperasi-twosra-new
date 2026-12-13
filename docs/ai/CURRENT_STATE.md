# Current State

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: status aktif proyek, area sensitif, dan risiko terkini

Kode terbaru tetap menjadi sumber kebenaran utama. Dokumen ini hanya ringkasan orientasi.

## 1. Status

| Area                                                               | Status                         |
| ------------------------------------------------------------------ | ------------------------------ |
| Backend API (manual payment, upload bukti, admin verifikasi)       | aktif                          |
| Modul QRIS dinamis                                                 | aktif, dengan unit test        |
| Frontend siswa (katalog, checkout, status pesanan, lacak)          | aktif                          |
| Frontend admin (dashboard, pesanan, produk, statistik, pengaturan) | aktif                          |
| Halaman verifikasi publik                                          | aktif                          |
| Notifikasi Telegram                                                | opsional, aktif bila env diisi |
| Header keamanan dokumen HTML & aset statis (`_headers`)            | aktif                          |
| Cache JSON API (`Cache-Control: no-store`)                         | aktif                          |
| Validasi ketat `POST /api/orders` (field asing ditolak `422`)      | aktif                          |
| CI GitHub Actions (`.github/workflows/ci.yml`)                     | aktif (push `main` + PR)       |
| Optimasi gambar eksternal (`/api/image-optimize`)                  | aktif, dipakai UI              |
| Rate limit tulis per IP / baca per `IP + token`                    | aktif                          |
| Retensi bukti R2 (`proofs/`, lifecycle 180 hari)                   | diputuskan: lifecycle 180 hari |
| Payment gateway                                                    | **dihapus permanen**           |
| Pencarian admin aman wildcard (`LIKE ... ESCAPE`)                  | aktif                          |
| `/api/image-optimize` memvalidasi magic bytes isi gambar           | aktif                          |
| Validasi tanggal kalender pada filter/daftar pesanan               | aktif                          |
| Index `(status, paid_at)` untuk statistik & ekspor                 | aktif (migration `0003`)       |
| Cache publik singkat katalog `/api/products` (15 detik)            | aktif                          |
| Jam operasional toko dapat diatur admin (teks tampilan)            | aktif                          |
| Target sentuh 44px di ponsel                                       | aktif                          |
| Ekspor CSV dengan filter `from`/`to` opsional                      | aktif                          |
| `customerInputSchema`/`approvePaymentSchema` strict                | aktif                          |

## 2. Keputusan Stabil

- pesanan dibuat saat checkout (`MENUNGGU_PEMBAYARAN`), bukan setelah dibayar
- total = `subtotal + unique_code` (kode acak 1–99), tanpa fee
- index unik parsial menjaga total antar pesanan `MENUNGGU_PEMBAYARAN`/`MENUNGGU_VERIFIKASI`
  tidak kembar; `DITOLAK` (masih menahan stok) dijaga query aplikasi sampai `expires_at`.
  Perluasan predicate index ke `DITOLAK` diputuskan **tidak** dibuat (lihat D-003); perilaku ini
  dikunci test `orders-query.test.ts`. Catatan: migration `0003` **ada**, tetapi isinya index
  `(status, paid_at)` + kolom jam operasional (D-022), bukan perluasan predicate tersebut.
- QRIS dinamis dibuat server dari string QRIS statis di `app_settings.qris_payload`
- bukti bayar di R2 prefix `proofs/`, hanya via route ber-otorisasi
- unggah bukti memperpanjang masa berlaku menjadi +24 jam
- approve = CAS + potong stok + reservasi `CONSUMED` + `payment_reviews`, dalam satu batch
- reject = `DITOLAK`, reservasi tetap ditahan, siswa boleh unggah ulang (maks. 5×)
- kedaluwarsa via cron 10 menit + lazy sweep; `DIBAYAR` tidak pernah kedaluwarsa
- statistik hanya menghitung `DIBAYAR`
- admin single session, PBKDF2-SHA256 100.000 iterasi, JWT cookie HttpOnly 1 jam
- rate limit berbasis D1 (tanpa Durable Object): tulis/administratif per IP (`order-create`
  60/10 mnt, `proof-upload` 30/10 mnt, login 8/15 mnt, `admin-mutate` 240/10 mnt), baca per
  `IP + token` (`order-read`/`verify-read` 120/10 mnt) agar NAT sekolah tidak saling mengunci, serta
  `image-optimize` 60/10 mnt per IP
- CSRF Origin/Referer check untuk semua request mutating; **tidak ada bypass** header/secret
- unggahan divalidasi MIME + magic bytes
- respons JSON `/api/*` memakai `Cache-Control: no-store`; hanya `/api/products` (cache 15 detik,
  bukan data pesanan), `/api/files/*`, dan `/api/image-optimize` yang menetapkan cache sendiri
- dokumen HTML & aset statis memakai header dari `apps/web/public/_headers`
  (CSP `default-src 'self'`, `X-Frame-Options: DENY`, HSTS, Referrer-Policy, Permissions-Policy)
- `createOrderSchema` strict termasuk objek bersarang `customer`; `approvePaymentSchema` juga strict:
  field asing (mis. `total`) ditolak `422`; `override_mismatch` wajib boolean
- antrean `MENUNGGU_VERIFIKASI` diurutkan `created_at ASC`; status lain `DESC`
- unggah bukti memperpanjang reservasi dalam satu batch dengan `orders.expires_at`
- perpanjangan reservasi dijaga `EXISTS orders.status='MENUNGGU_VERIFIKASI'` **dan**
  `orders.expires_at` yang baru, sehingga balapan dua unggahan tidak memperpanjang stok
  melebihi masa berlaku pesanan
- respons `429` menyertakan header `Retry-After` + `retry_after_seconds`
- mutasi React Query (`retry: false`) untuk mencegah pesanan/unggahan ganda saat jaringan putus
- daftar admin & ekspor CSV tetap utuh untuk > 100 pesanan (item diambil per 90 id)
- ekspor CSV menerima `from`/`to` (WIB) opsional; tanpa filter tetap memuat seluruh pesanan lunas
- CI menjalankan `pnpm install --frozen-lockfile` + `typecheck`, `test`, `lint`, `format:check`,
  `build` (pnpm 12.4.2, Node 22.12) pada push `main` dan PR
- retensi bukti bayar memakai **R2 Object Lifecycle 180 hari** (operasional, bukan kode; cron
  aplikasi tidak menghapus objek R2). Pasang sekali per environment:
  `pnpm exec wrangler r2 bucket lifecycle add koperasi-media proofs-180d "proofs/" --expire-days 180`
- `GET /api/image-optimize` dipakai `ProductImage` untuk `image_url` eksternal `http(s)` di katalog,
  keranjang, dan tabel produk admin, dengan fallback ke URL asli bila optimizer menolak
- `/api/image-optimize` memeriksa **magic bytes** isi gambar (JPG/PNG/WebP) sebelum meneruskan,
  jadi `Content-Type` dari server sumber tidak dipercaya sendirian
- dark mode aktif penuh (`apps/web/src/styles/tokens.css`, `apps/web/src/lib/theme.ts`, toggle layout)
- pencarian admin memakai `LIKE ? ESCAPE '\'` sehingga `%`/`_` dari kata kunci tidak
  mencocokkan seluruh tabel
- `isoDateSchema` memvalidasi tanggal kalender (`2026-13-01`/`2026-02-30` ditolak `422`, bukan 500)
- token pesanan/verifikasi yang bentuknya tidak masuk akal ditolak `404` **sebelum** rate limit,
  sehingga token sampah tidak menulis baris `rate_limit_windows`
- `JWT_SECRET` yang masih berisi nilai contoh ditolak saat `ENVIRONMENT=production`
- approve yang gagal memotong stok tidak lagi senyap: dicatat sebagai audit
  `ORDER_APPROVE_STOCK_MISMATCH` + alert Telegram topic `Security`
- tombol "Simpan status toko" dan "Simpan QRIS" menyimpan bagiannya masing-masing, sehingga
  menutup toko darurat tidak terblokir oleh string QRIS yang belum valid
- `GET /api/products` memakai `Cache-Control: public, max-age=15, stale-while-revalidate=30`
  (bukan data pesanan); server tetap menghitung ulang stok/harga saat checkout
- index `idx_orders_status_paid (status, paid_at)` dipasang lewat `migrations/0003_audit_hardening.sql`
- jam operasional (`open_time`/`close_time` di `app_settings`, default `07:00`/`15:30`) hanya untuk
  teks tampilan; **bukan** pembatas checkout dan tidak mengubah `PICKUP_SLOTS`
- `APP_NAME` tetap env var dan hanya memengaruhi `app_name` pada `GET /api/store`; merek di UI
  masih copy tetap (diputuskan dibiarkan, lihat D-023)
- kontrol utama (Button/IconButton/Tabs/Pagination/stepper) memakai target sentuh 44px di ponsel,
  tetap rapat di `sm`/desktop (D-026)

## 3. Area Sensitif

1. `apps/api/src/services/order-create.ts` — reservasi stok & alokasi kode unik.
2. `apps/api/src/services/admin-orders.ts` — approve/reject, CAS, batch stok.
3. `apps/api/src/services/proof.ts` — unggahan, magic bytes, R2, transisi status.
4. `apps/api/src/middleware/auth.ts` + `services/auth.ts` — sesi tunggal admin.
5. `apps/api/src/lib/rate-limit.ts` — fixed window lintas isolate + kunci `IP`/`IP + token`.
6. `packages/qris/src/converter.ts` — perhitungan CRC & penyisipan nominal.
7. `apps/web/src/lib/auth.tsx` + `lib/api.ts` — penanganan 401 dan `SESSION_REPLACED`.
8. `apps/api/src/db/orders.ts` — urutan antrean, pemecahan query `IN`, total pesanan aktif.
9. `apps/web/public/_headers` — CSP & header keamanan dokumen/aset statis.
10. `apps/web/src/lib/query.ts` — retry mutasi (wajib `false`) dan default cache.
11. `apps/web/src/lib/image.ts` + `components/ui/ProductImage.tsx` — URL optimizer & fallback gambar.
12. `.github/workflows/ci.yml` — gate CI (jangan dihapus/dinonaktifkan).

## 4. Risiko / Follow-Up yang Diketahui

- **Belum ada test integrasi D1 nyata/R2/browser.** Wiring HTTP + beberapa route sudah diuji dengan
  D1 palsu (lihat hitungan test di `docs/TESTING.md`), tetapi query D1 nyata, unggahan R2, dan alur admin penuh masih manual
  (`docs/TESTING.md`). Menambah `@cloudflare/vitest-pool-workers` 0.23 berarti menurunkan Vitest ke 4.x.
- **Belum ada verifikasi visual otomatis** (screenshot regression). Gate desain masih manual.
- **Refund manual** tidak tercatat di sistem; hanya kebijakan luring.
- **Nomor WA admin** disimpan di `app_settings` dan ditampilkan publik — pastikan memang nomor
  yang boleh dihubungi siswa.
- **D1 free tier**: pantau baris dibaca/hari bila trafik naik (indeks sudah dipasang untuk query utama).
- **Ekspor CSV tanpa filter tetap tanpa batas baris**: seluruh pesanan lunas dimuat ke memori
  Worker. Filter `from`/`to` sudah tersedia, tetapi paginasi/streaming tetap perlu bila jumlah
  pesanan lunas tumbuh sangat besar.
- **Approve yang gagal memotong stok** tetap meninggalkan pesanan `DIBAYAR`; sistem hanya
  memberi alert + audit, koreksi stok fisik masih manual.

## 5. Perintah Verifikasi

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm format:check
pnpm build
```

Gate yang sama dijalankan CI (`.github/workflows/ci.yml`) pada push `main` dan pull request; jalankan
lokal sebelum push agar CI bukan tempat pertama kegagalan ditemukan.

## 6. Baca Selanjutnya

- `docs/ai/START_HERE.md`
- `docs/ai/DECISIONS.md`
- `WORKFLOW.md`
- `docs/API.md`
- `docs/TESTING.md`
