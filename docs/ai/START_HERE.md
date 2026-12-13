# START HERE — Orientasi AI Agent

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: orientasi 5 menit sebelum menyentuh kode

## 1. Apa Proyek Ini

Sistem pemesanan koperasi sekolah (Koperasi TWOSRA) di Cloudflare Workers + D1 + R2, frontend
React 19. Pembayaran memakai **QRIS dinamis** buatan sendiri + **verifikasi manual oleh admin**
(unggah bukti foto). Tidak ada payment gateway.

## 2. Peta 60 Detik

```
packages/shared     status, batas nilai, skema zod, tipe DTO, format Rupiah/WIB  (dipakai semua)
packages/qris       string QRIS statis -> dinamis + render SVG QR (parser, validator, converter, qr)
apps/api            Hono 5 di Workers: routes -> services -> db, cron cleanup, Telegram
apps/web            React 19: pages/student (katalog..status), pages/admin (dashboard..pengaturan)
apps/web/public     _headers: CSP & header keamanan dokumen HTML/aset statis
migrations/         skema D1: orders, order_items, stock_reservations, payment_reviews, ...
```

Alur paling penting: **checkout → QRIS dinamis → unggah bukti → admin approve → stok dipotong**.

## 3. Tiga Hal yang Paling Sering Bikin Bug

1. **Uang.** Jangan pernah menghitung total di frontend untuk data final. Semua nominal berasal dari
   respons server (`subtotal`, `unique_code`, `total_amount`). Format lewat `@koperasi/shared`.
2. **Stok.** Reservasi stok dijaga guard SQL; jangan memindahkan logika reserve keluar dari
   `services/order-create.ts` tanpa memikirkan dua checkout bersamaan.
3. **Transisi status.** Semua aksi admin wajib compare-and-set. Jangan menulis
   `UPDATE orders SET status=...` tanpa `WHERE status = ...` yang sesuai.

## 4. File yang Paling Sering Disentuh

| Butuh mengubah        | Mulai dari                                                             |
| --------------------- | ---------------------------------------------------------------------- |
| endpoint baru         | `apps/api/src/routes/*.ts` + `docs/API.md`                             |
| aturan validasi/batas | `packages/shared/src/schemas.ts` + `domain.ts`                         |
| alur checkout         | `apps/api/src/services/order-create.ts`                                |
| alur verifikasi admin | `apps/api/src/services/admin-orders.ts`                                |
| QRIS                  | `packages/qris/src/converter.ts`, `parser.ts`, `validator.ts`, `qr.ts` |
| tampilan siswa        | `apps/web/src/pages/student/*`                                         |
| tampilan admin        | `apps/web/src/pages/admin/*`                                           |
| token desain          | `apps/web/src/styles/tokens.css` + `DESIGN.md`                         |

## 5. Perintah Minimum

```bash
pnpm install
pnpm typecheck && pnpm test && pnpm lint && pnpm format:check && pnpm build
pnpm dev                       # butuh .dev.vars + database lokal
pnpm db:migrate:local && pnpm db:seed:local
```

Gate yang sama juga dijalankan CI (`.github/workflows/ci.yml`) pada push `main` dan pull request.

## 6. Baca Selanjutnya

- `docs/ai/CURRENT_STATE.md` — status, area sensitif, gap yang diketahui
- `docs/ai/DECISIONS.md` — mengapa desainnya begini
- `WORKFLOW.md` — alur bisnis lengkap
- `docs/API.md` — kontrak endpoint
- `AGENTS.md` — aturan kerja wajib

## 7. Aturan Emas

- jangan menambahkan gateway pembayaran;
- jangan membuat bukti bayar dapat diakses publik;
- jangan menghapus CSRF, rate limit, magic-byte check, atau session check;
- jangan menambah bypass CSRF berbasis header/secret (tidak ada pemanggil non-browser);
- jangan menghapus/menonaktifkan `.github/workflows/ci.yml`;
- jangan menghapus/melonggarkan `apps/web/public/_headers` (CSP & header dokumen HTML);
- jangan memberi cache publik pada respons `/api/*` berisi data pesanan (`no-store` sudah dipasang);
- jangan melonggarkan `createOrderSchema` (strict) atau mengaktifkan retry otomatis pada mutasi;
- jalankan `pnpm typecheck && pnpm test && pnpm lint && pnpm format:check && pnpm build` sebelum
  menyatakan selesai.
