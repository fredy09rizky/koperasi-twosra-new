# Agent Instructions — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: aturan cepat untuk AI agent yang mulai bekerja di repo ini

## 1. Urutan Baca Sebelum Menyentuh Kode

Jangan membaca seluruh repo. Gunakan urutan ini:

1. `docs/ai/START_HERE.md`
2. `docs/ai/CURRENT_STATE.md`
3. `WORKFLOW.md` bila tugas menyentuh alur bisnis
4. `docs/API.md` bila tugas menyentuh endpoint atau kontrak data
5. `docs/ai/DECISIONS.md` bila butuh alasan desain
6. baru file kode yang relevan

## 2. Prioritas Sumber Kebenaran

Jika dokumen saling bertentangan:

1. kode terbaru + `migrations/0001_init.sql`
2. `docs/API.md` (kontrak antar lapisan)
3. `WORKFLOW.md`
4. `docs/ai/CURRENT_STATE.md`
5. `docs/ai/DECISIONS.md`
6. `MIGRATION.md` (konteks historis, bukan perilaku aktif)

## 3. Kebenaran Proyek yang Tidak Boleh Dilanggar

- **tidak ada payment gateway**; pembayaran diverifikasi manual oleh admin. Jangan menambahkan
  integrasi gateway, webhook payment, atau kolom `gateway_*`.
- pesanan dibuat **saat checkout**, bukan setelah pembayaran.
- server adalah satu-satunya yang boleh menghitung `subtotal`, `unique_code`, dan `total_amount`.
- stok publik = `products.stock` − reservasi `RESERVED` yang belum kedaluwarsa.
- kode unik acak 1–99 + index unik parsial menjaga total antar pesanan aktif tidak kembar.
- bukti bayar **bukan** aset publik: prefix R2 `proofs/` hanya via route ber-otorisasi.
- transisi status admin wajib compare-and-set (`WHERE status = ...`); aksi ganda harus `409`.
- approve memotong stok dan mengubah reservasi menjadi `CONSUMED` dalam satu batch.
- reject **tidak** melepas reservasi; siswa boleh unggah ulang sampai `expires_at`.
- unggah bukti memperpanjang `expires_at` menjadi +24 jam dan memperpanjang reservasi.
- status pengambilan satu arah `BELUM_DIAMBIL → SUDAH_DIAMBIL`, hanya dari admin.
- statistik hanya menghitung pesanan `DIBAYAR`.
- sesi admin tunggal; ganti password mengakhiri semua sesi.
- CSRF aktif untuk semua request mutating; cookie admin `SameSite=Strict`.
- tidak ada bypass CSRF berbasis header; jangan menambahkannya kembali.
- rate limit: endpoint tulis/administratif per IP (`order-create` 60/10m, `proof-upload` 30/10m),
  endpoint baca per **IP + token** (`order-read`/`verify-read` 120/10m) agar NAT sekolah aman.
- unggahan divalidasi MIME **dan** magic bytes.
- `/api/image-optimize` juga memvalidasi magic bytes isi gambar; header `Content-Type` sumber
  tidak boleh dipercaya sendirian.
- pencarian admin memakai `LIKE ? ESCAPE '\'`; jangan menambah `%`/`_` mentah ke SQL.
- token pesanan/verifikasi divalidasi bentuknya (`isPlausibleOrderToken`) sebelum rate limit.
- CSV meng-escape sel berpotensi formula (`=`, `+`, `-`, `@`, tab, CR) dengan apostrof.
- approve yang gagal memotong stok wajib memberi audit + alert, jangan hanya `logger.error`.
- header keamanan dokumen HTML/aset statis berasal dari `apps/web/public/_headers` (CSP,
  `X-Frame-Options: DENY`, HSTS). Jangan menghapus atau melonggarkannya tanpa analisis.
- respons JSON `/api/*` memakai `Cache-Control: no-store`; jangan menambahkan cache publik untuk
  endpoint berisi data pesanan.
- `createOrderSchema` bersifat strict: field asing dari browser (mis. `total`) ditolak `422`.
- antrean `MENUNGGU_VERIFIKASI` diurutkan tertua dulu (`ORDER BY created_at ASC`).
- semua status, batas nilai, skema zod, dan format Rupiah/WIB berasal dari `packages/shared`.
  Jangan mendefinisikan ulang.
- `APP_NAME` adalah env var yang hanya dikirim sebagai `app_name` pada `GET /api/store`; UI belum
  membacanya (merek di layout masih tetap). Jangan mengklaim env ini mengubah tampilan tanpa
  menyentuh copy UI.
- `migrations/0003_audit_hardening.sql` berisi index statistik + kolom jam operasional; jalankan
  bersama `0001` (`pnpm db:migrate:local` sudah mengurutkannya). `ALTER TABLE ADD COLUMN` tidak
  idempoten — jangan mengulang file itu di database yang sudah dimigrasi.

## 4. Routing Berdasarkan Domain

| Domain                        | File utama                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| Kontrak API & tipe DTO        | `docs/API.md`, `packages/shared/src/api.ts`                                                               |
| Aturan & batas bisnis         | `packages/shared/src/domain.ts`, `packages/shared/src/schemas.ts`                                         |
| Format Rupiah/WIB             | `packages/shared/src/format.ts`                                                                           |
| Pembuatan pesanan & reservasi | `apps/api/src/services/order-create.ts`, `pricing.ts`, `unique-amount.ts`, `db/reservations.ts`           |
| Bukti bayar & unggahan        | `apps/api/src/services/proof.ts`, `lib/magic-bytes.ts`, `routes/orders.ts`                                |
| Verifikasi admin              | `apps/api/src/services/admin-orders.ts`, `routes/admin.ts`                                                |
| Autentikasi admin             | `apps/api/src/services/auth.ts`, `lib/crypto.ts`, `middleware/auth.ts`                                    |
| QRIS dinamis                  | `packages/qris/src/*`                                                                                     |
| Statistik & ekspor            | `apps/api/src/services/stats.ts`, `csv.ts`, `routes/admin.ts`                                             |
| Cleanup & cron                | `apps/api/src/services/cleanup.ts`, `apps/api/src/index.ts`                                               |
| Rate limit & CSRF             | `apps/api/src/lib/rate-limit.ts`, `middleware/csrf.ts`, `lib/constants.ts`                                |
| Header keamanan dokumen       | `apps/web/public/_headers` (aset statis), `apps/api/src/index.ts` (API)                                   |
| Optimasi gambar eksternal     | `apps/api/src/services/image-optimizer.ts`, `apps/web/src/lib/image.ts`, `components/ui/ProductImage.tsx` |
| UI siswa                      | `apps/web/src/pages/student/*`, `components/layout/StudentLayout.tsx`                                     |
| UI admin                      | `apps/web/src/pages/admin/*`, `components/layout/AdminLayout.tsx`                                         |
| Sistem desain                 | `apps/web/src/styles/*`, `apps/web/src/components/ui/*`, `DESIGN.md`                                      |

## 5. Perintah Penting

| Perintah                                       | Fungsi                                              |
| ---------------------------------------------- | --------------------------------------------------- |
| `pnpm dev`                                     | build frontend + `wrangler dev` di `localhost:8787` |
| `pnpm dev:api` / `pnpm dev:web`                | jalankan Worker / Vite dev terpisah                 |
| `pnpm typecheck`                               | `tsc --noEmit` semua paket                          |
| `pnpm test`                                    | unit test `packages/qris` + `apps/api`              |
| `pnpm lint` / `pnpm format:check`              | kualitas kode                                       |
| `pnpm build`                                   | build frontend ke `apps/web/dist`                   |
| `pnpm db:migrate:local` / `pnpm db:seed:local` | siapkan D1 lokal                                    |
| `pnpm admin:create`                            | buat akun admin (password dari prompt/stdin/env)    |
| `pnpm smoke:e2e`                               | smoke test E2E terhadap Worker yang berjalan        |
| `pnpm deploy`                                  | build + `wrangler deploy`                           |

## 6. Konvensi Kode

- TypeScript strict, `verbatimModuleSyntax` (gunakan `import type`), `noUncheckedIndexedAccess`.
- Indentasi tab, kutip tunggal, titik koma, komentar dalam Bahasa Indonesia.
- File fokus, maksimal ±300 baris. Kalau membesar, pecah per tanggung jawab.
- Jangan `console.log` untuk logika bisnis; gunakan structured logger di `apps/api/src/lib/logger.ts`.
- Frontend: tidak ada `any`, tidak ada `alert/confirm/prompt`, tidak ada CDN eksternal.
  `dangerouslySetInnerHTML` hanya untuk SVG QR dari server (`qr_svg` & `preview_qr_svg`), dan
  **wajib** melewati `sanitizeQrSvg` sebelum dipasang.
- Semua uang & tanggal diformat lewat `@koperasi/shared`; jangan hitung sendiri.
- Label UI dalam Bahasa Indonesia yang ringkas; jangan menambah paragraf pengantar panjang.

## 7. Larangan Khusus

- Jangan mengubah `migrations/0001_init.sql` untuk perubahan non-breaking. Buat migration baru
  (`0003_*.sql`) dan catat di `docs/ai/DECISIONS.md`.
- Jangan menaikkan `compatibility_date` di `wrangler.jsonc` tanpa menguji `pnpm dev` + semua test.
- Jangan meng-commit `.dev.vars`, `.env`, `node_modules`, `apps/web/dist`, `.wrangler`.
- Jangan menambahkan dependency baru tanpa alasan kuat; preferensi: paket yang sudah ada.
- Jangan menghapus validasi keamanan (CSRF, rate limit, magic bytes, session check) saat refactor UI.
- Jangan menghapus/melonggarkan CSP dan header di `apps/web/public/_headers`, dan jangan memberi
  cache publik pada respons `/api/*` berisi data pesanan.
- Jangan mengubah `RATE_LIMITS` atau kunci rate limit tanpa mempertimbangkan NAT sekolah & rotasi
  IPv6; endpoint baca wajib memakai kunci IP+token, endpoint tulis boleh per IP.
- Jangan menghapus atau menonaktifkan `.github/workflows/ci.yml`.

## 8. Definisi Selesai

Sebuah perubahan dianggap selesai bila:

1. `pnpm typecheck`, `pnpm test`, `pnpm build` lulus;
2. `pnpm lint` dan `pnpm format:check` tidak menambah masalah baru;
3. perilaku sesuai `WORKFLOW.md` dan bentuk respons sesuai `docs/API.md`;
4. tidak ada istilah `pakasir`/`gateway_` baru;
5. logika berisiko (uang, stok, transisi status, format) punya test unit;
6. CI (`.github/workflows/ci.yml`) lulus: typecheck, test, lint, format:check, build;
7. dokumentasi yang terpengaruh diperbarui di commit yang sama.

## 9. Encoding

- semua file UTF-8, line ending LF, newline di akhir file.
- jika terminal menampilkan mojibake, verifikasi isi file langsung sebelum menyimpulkan kerusakan.
