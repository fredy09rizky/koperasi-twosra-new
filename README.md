# Koperasi TWOSRA — Sistem Pemesanan & Pembayaran Manual

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: pintu masuk utama untuk manusia dan GitHub

Sistem pemesanan koperasi sekolah berbasis **Cloudflare Workers + D1 + R2**, dengan frontend
**React 19 + TypeScript + Vite + Tailwind CSS 4**. Pembayaran memakai **QRIS dinamis** yang
dibuat server dari string QRIS statis milik koperasi, lalu **diverifikasi manual oleh admin**
setelah siswa mengunggah bukti pembayaran.

Versi ini menggantikan integrasi payment gateway (Pakasir) yang sudah tidak aktif. Alasan dan
daftar perubahannya ada di [`MIGRATION.md`](MIGRATION.md).

## Kenapa manual?

Payment gateway otomatis memang nyaman, tetapi bergantung pada penyedia pihak ketiga yang bisa
berhenti beroperasi. Alur manual dirancang supaya koperasi tetap berjalan penuh tanpa ketergantungan itu:

1. Server membuat QRIS dinamis dengan nominal **tepat** (subtotal + kode unik Rp1–99), jadi siswa
   tidak perlu mengetik nominal dan admin tidak perlu menebak pembayaran untuk pesanan yang totalnya sama.
2. Siswa membayar dari aplikasi apa pun (GoPay, OVO, DANA, ShopeePay, m-banking), lalu mengunggah foto bukti.
3. Admin memeriksa bukti dan nominal yang benar-benar masuk, lalu menyetujui atau menolak.

Tidak ada polling gateway, tidak ada callback webhook, tidak ada fee gateway.

## Alur Inti

```
Katalog → Keranjang → Checkout (form identitas)
        → Server: hitung total dari DB + kode unik acak 1..99
        → Server: string QRIS statis → QRIS dinamis (nominal) → SVG QR
        → Siswa bayar → unggah foto bukti → MENUNGGU_VERIFIKASI
        → Admin periksa bukti & nominal → setujui (DIBAYAR) / tolak (DITOLAK + alasan)
        → Siswa ambil barang → admin tandai SUDAH_DIAMBIL
```

Status pesanan: `MENUNGGU_PEMBAYARAN`, `MENUNGGU_VERIFIKASI`, `DIBAYAR`, `DITOLAK`,
`KEDALUWARSA`, `DIBATALKAN`. Detail transisi di [`WORKFLOW.md`](WORKFLOW.md).

## Fitur

### Siswa

- katalog produk dengan stok tersedia mendekati real-time (refetch saat tab kembali fokus),
  pencarian, filter kategori, dan urutan harga
- keranjang di `localStorage` (maks. 5 jenis barang, 20 unit per barang)
- checkout dengan validasi server; total tidak pernah dipercaya dari browser
- halaman pesanan: QRIS dinamis, rincian nominal + kode unik, hitung mundur, unggah/ganti bukti
- lacak pesanan lewat kode pesanan, bukti pembayaran, dan struk PDF
- halaman verifikasi publik lewat tautan/URL untuk membuktikan keabsahan struk

### Admin

- login single-session (login baru menendang sesi lama), ubah password dengan kebijakan kuat
- antrean verifikasi pembayaran: lihat bukti, cocokkan nominal, setujui/tolak dengan alasan
- penandaan pengambilan barang satu arah `BELUM_DIAMBIL → SUDAH_DIAMBIL`
- CRUD produk + unggah gambar ke R2
- gambar produk eksternal (allowlist domain) dioptimasi server lewat `/api/image-optimize`
- statistik dari pesanan **DIBAYAR saja**: pendapatan, jumlah pesanan, produk terlaris, tren harian
- ekspor CSV (ramah Excel, dengan filter tanggal opsional) dan laporan PDF
- pengaturan toko buka/tutup, jam operasional, string QRIS + validasi & pratinjau QR, foto QRIS,
  nomor WA admin

### Backend

- Hono 5 di Cloudflare Workers, D1 (data), R2 (media), cron 10 menit untuk kedaluwarsa & reservasi
- reservasi stok anti-oversell dengan guard SQL, kode unik anti-tabrakan lewat index unik parsial
- rate limit lintas isolate berbasis D1 (tulis per IP, baca per IP+token), CSRF Origin check,
  PBKDF2 + JWT HttpOnly cookie
- validasi unggahan memakai MIME **dan** magic bytes; bukti bayar tidak pernah disajikan publik
- katalog boleh di-cache publik singkat (15 detik); semua respons berisi data pesanan `no-store`
- notifikasi Telegram opsional (Order / Security / Admin), tidak pernah menggagalkan transaksi
- structured logging, validasi environment di setiap request `/api/*`
- header keamanan berlapis: `/api/*` dari Worker; dokumen HTML & aset statis dari
  `apps/web/public/_headers` (CSP, X-Frame-Options, HSTS, Permissions-Policy)

## Tampilan

| Toko siswa (desktop)                                   | Status pembayaran (mobile)                                |
| ------------------------------------------------------ | --------------------------------------------------------- |
| ![Toko siswa](docs/screenshots/storefront-desktop.png) | ![Status pembayaran](docs/screenshots/payment-mobile.png) |

| Dashboard admin                                          | Verifikasi bukti bayar                                           |
| -------------------------------------------------------- | ---------------------------------------------------------------- |
| ![Dashboard admin](docs/screenshots/admin-dashboard.png) | ![Verifikasi bukti bayar](docs/screenshots/admin-verifikasi.png) |

Tampilan mobile toko: [`docs/screenshots/storefront-mobile.png`](docs/screenshots/storefront-mobile.png).

## Stack & Versi

| Lapisan        | Teknologi                                | Versi                               |
| -------------- | ---------------------------------------- | ----------------------------------- |
| Runtime        | Cloudflare Workers                       | `compatibility_date` **2026-12-11** |
| API            | Hono                                     | 5.x                                 |
| Database       | Cloudflare D1 (SQLite)                   | —                                   |
| Object storage | Cloudflare R2                            | —                                   |
| Frontend       | React + TypeScript                       | 19.3 / 6.0                          |
| Build          | Vite + Tailwind CSS                      | 8.4 / 4.3                           |
| Data fetching  | TanStack Query                           | 5.x                                 |
| Tabel & grafik | React Router, Recharts, jsPDF            | 7.x / 3.x / 4.x                     |
| Tooling        | wrangler, pnpm, ESLint, Prettier, Vitest | 4.x / 12.x / 10.x / 3.x / 5.x       |

Catatan kompatibilitas: TypeScript dipatok di **6.0.x** karena `typescript-eslint` 8.x (versi
terbaru) belum mendukung TypeScript 7. Detail di [`docs/TESTING.md`](docs/TESTING.md).

## Struktur Repo

```text
.
├─ apps/
│  ├─ api/                    Worker: Hono, D1, R2, cron, rate limit, Telegram
│  └─ web/                    React 19 + Vite + Tailwind 4 (build ke apps/web/dist; _headers = header keamanan)
├─ packages/
│  ├─ qris/                   parser, validator, konverter static→dynamic QRIS + render SVG
│  └─ shared/                 status, batas nilai, skema zod, tipe DTO, format Rupiah/WIB
├─ migrations/                0001_init.sql, 0002_seed_dev.sql, 0003_audit_hardening.sql
├─ scripts/                   create-admin.mjs, e2e-smoke.mjs
├─ docs/                      API.md, TESTING.md, ai/*
├─ wrangler.jsonc             binding D1/R2 + assets + cron + compatibility_date
├─ WORKFLOW.md                sumber kebenaran alur bisnis
├─ DESIGN.md                  sistem desain & token UI
├─ DEPLOY.md                  panduan deploy production
├─ MIGRATION.md               kenapa & apa yang berubah dari v1
└─ AGENTS.md                  pintu masuk untuk AI agent
```

## Quick Start

Prasyarat: **Node.js ≥ 22.12**, **pnpm 12**, akun Cloudflare (hanya untuk deploy).

```bash
# 1. Dependensi
pnpm install

# 2. Konfigurasi lokal
#    Windows: Copy-Item .dev.vars.example .dev.vars
cp .dev.vars.example .dev.vars
#    isi JWT_SECRET (minimal 32 karakter) dengan nilai acak

# 3. Siapkan database lokal (menjalankan 0001 lalu 0003)
pnpm db:migrate:local
pnpm db:seed:local

# 4. Buat akun admin (password diminta lewat prompt, tidak tersimpan di shell history)
node scripts/create-admin.mjs admin
pnpm exec wrangler d1 execute koperasi_db --local --command "<SQL dari langkah 4>"

# 5. Jalankan
pnpm dev            # build frontend + wrangler dev  -> http://localhost:8787
```

Untuk pengembangan frontend dengan HMR, jalankan dua terminal:

```bash
pnpm dev:api        # Worker di http://localhost:8787
pnpm dev:web        # Vite di http://localhost:5173 (proxy /api ke 8787)
```

Gunakan `http://localhost` (bukan `http://127.0.0.1`) saat login admin di browser lokal:
cookie sesi ber-flag `Secure`, dan sebagian browser hanya menganggap `localhost` sebagai origin aman.

URL penting:

| Halaman       | URL                                 |
| ------------- | ----------------------------------- |
| Toko siswa    | `http://localhost:8787/`            |
| Login admin   | `http://localhost:8787/admin/login` |
| Lacak pesanan | `http://localhost:8787/lacak`       |

Sebelum bisa checkout, isi **string QRIS** di menu admin → Pengaturan. Tanpa string QRIS, checkout
ditolak dengan `PAYMENT_NOT_CONFIGURED` (disengaja agar tidak ada pembayaran tanpa instruksi jelas).

## Environment Variables

| Variable                  | Wajib | Fungsi                                                                                         |
| ------------------------- | ----- | ---------------------------------------------------------------------------------------------- |
| `JWT_SECRET`              | ya    | secret JWT sesi admin, minimal 32 karakter; nilai contoh ditolak saat `ENVIRONMENT=production` |
| `ENVIRONMENT`             | ya    | `development` atau `production` (`test` untuk unit test)                                       |
| `APP_NAME`                | tidak | nama toko yang dikirim sebagai `app_name` pada `GET /api/store` (UI belum membacanya)          |
| `TELEGRAM_BOT_TOKEN`      | tidak | token bot notifikasi                                                                           |
| `TELEGRAM_CHAT_ID`        | tidak | chat/group tujuan notifikasi                                                                   |
| `TELEGRAM_TOPIC_ORDER`    | tidak | thread topic pesanan                                                                           |
| `TELEGRAM_TOPIC_SECURITY` | tidak | thread topic keamanan                                                                          |
| `TELEGRAM_TOPIC_ADMIN`    | tidak | thread topic aktivitas admin                                                                   |
| `IMAGE_ALLOWED_DOMAINS`   | tidak | allowlist domain gambar eksternal untuk optimasi                                               |

Salin `.dev.vars.example` → `.dev.vars` untuk lokal. Untuk production, gunakan
`wrangler secret put` — lihat [`DEPLOY.md`](DEPLOY.md).

Catatan `APP_NAME`: nilainya dikirim server sebagai `app_name` pada `GET /api/store`, tetapi
komponen UI saat ini memakai merek tetap "Koperasi TWOSRA". Mengubah nama tampilan berarti
menyentuh copy UI; env var ini sengaja dipertahankan agar kontrak API stabil (lihat D-023).

## API

Kontrak lengkap: [`docs/API.md`](docs/API.md). Ringkasnya:

- publik: `GET /api/health`, `/api/products`, `/api/store`, `/api/verify/:token`, `/api/files/*`,
  `/api/image-optimize`
- siswa: `POST /api/orders`, `GET /api/orders/:token`, `POST /api/orders/:token/proof`, `/cancel`
- admin: `/api/admin/login|logout|session|password`, `/api/admin/orders*`, `/api/admin/products*`,
  `/api/admin/settings*`, `/api/admin/stats`, `/api/admin/orders/export.csv`,
  `/api/admin/image-policy`

## Testing & QA

```bash
pnpm typecheck          # semua paket
pnpm test               # unit test qris + api
pnpm lint
pnpm format:check
pnpm build              # build frontend (wajib sukses sebelum deploy)
```

CI GitHub Actions (`.github/workflows/ci.yml`) menjalankan gate yang sama pada setiap push ke
`main` dan pull request.

Checklist manual (alur siswa + admin end-to-end) ada di [`docs/TESTING.md`](docs/TESTING.md).

## Deploy

Production setup lengkap ada di [`DEPLOY.md`](DEPLOY.md). Ringkasnya:

```bash
pnpm exec wrangler login
pnpm exec wrangler d1 create koperasi_db          # salin database_id ke wrangler.jsonc
pnpm exec wrangler r2 bucket create koperasi-media
pnpm exec wrangler d1 execute koperasi_db --remote --file=migrations/0001_init.sql
pnpm exec wrangler d1 execute koperasi_db --remote --file=migrations/0003_audit_hardening.sql
pnpm exec wrangler secret put JWT_SECRET
# set secret Telegram bila dipakai
pnpm deploy                             # build frontend + wrangler deploy
```

## Dokumentasi

| Dokumen                                          | Isi                                                      |
| ------------------------------------------------ | -------------------------------------------------------- |
| [`WORKFLOW.md`](WORKFLOW.md)                     | alur bisnis, state machine, aturan stok, failure mode    |
| [`docs/API.md`](docs/API.md)                     | kontrak REST, DTO, rate limit, aturan keamanan           |
| [`DEPLOY.md`](DEPLOY.md)                         | setup production, secret, migrasi DB, operasional        |
| [`DESIGN.md`](DESIGN.md)                         | sistem desain, token warna/tipe, komponen, aksesibilitas |
| [`SECURITY.md`](SECURITY.md)                     | model ancaman, kontrol keamanan, checklist go-live       |
| [`MIGRATION.md`](MIGRATION.md)                   | perbandingan v1 (Pakasir) vs v2 (verifikasi manual)      |
| [`docs/TESTING.md`](docs/TESTING.md)             | perintah uji, checklist manual, matriks regresi          |
| [`docs/ai/START_HERE.md`](docs/ai/START_HERE.md) | orientasi cepat untuk AI agent                           |
| [`AGENTS.md`](AGENTS.md)                         | aturan kerja AI agent di repo ini                        |

## Lisensi

MIT — lihat [`LICENSE`](LICENSE). Modul `packages/qris` diadaptasi dari
[verssache/qris-dinamis](https://github.com/verssache/qris-dinamis) (MIT).
