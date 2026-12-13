# Panduan Deploy — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: setup production, secret, migrasi database, dan operasional rutin

## 1. Ringkasan Arsitektur Deploy

Satu Cloudflare Worker melayani dua hal sekaligus:

- `/api/*` → aplikasi Hono (`apps/api`)
- semua path lain → aset statis hasil build React (`apps/web/dist`) dengan fallback SPA

Resource yang dibutuhkan:

| Resource     | Nama default      | Kegunaan                                      |
| ------------ | ----------------- | --------------------------------------------- |
| Worker       | `koperasi-twosra` | menjalankan API + menyajikan UI               |
| D1 database  | `koperasi_db`     | seluruh data transaksi                        |
| R2 bucket    | `koperasi-media`  | gambar produk, foto QRIS, bukti bayar         |
| Cron trigger | `*/10 * * * *`    | kedaluwarsakan pesanan & bersihkan rate limit |

## 2. Prasyarat

- Node.js ≥ 22.12 dan pnpm 12
- akun Cloudflare dengan Workers Paid? **Tidak wajib** — free plan cukup untuk D1 + R2 + Workers.
  Perhatikan kuota free (D1: 5 GB storage, 5 juta baris dibaca/hari; R2: 10 GB).
- akses ke repo dan `wrangler` yang sudah login

```bash
pnpm install
pnpm exec wrangler login   # wrangler sudah devDependency; jangan pakai versi global
```

## 3. Setup Pertama Kali

### 3.1 Buat resource

```bash
pnpm exec wrangler d1 create koperasi_db
pnpm exec wrangler r2 bucket create koperasi-media
```

Salin `database_id` dari output D1 ke `wrangler.jsonc`:

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "koperasi_db",
    "database_id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
  }
]
```

Nama bucket R2 bisa berbeda; sesuaikan `r2_buckets[0].bucket_name`.
Bucket **tidak perlu** dibuat publik — semua penyajian lewat Worker.

Pasang retensi bukti bayar (keputusan: 180 hari, hanya prefix `proofs/`; gambar produk tidak
terpengaruh):

```bash
pnpm exec wrangler r2 bucket lifecycle add koperasi-media proofs-180d "proofs/" --expire-days 180
pnpm exec wrangler r2 bucket lifecycle list koperasi-media
```

### 3.2 Jalankan skema database

```bash
pnpm exec wrangler d1 execute koperasi_db --remote --file=migrations/0001_init.sql
pnpm exec wrangler d1 execute koperasi_db --remote --file=migrations/0003_audit_hardening.sql
```

Skema ini bersifat bootstrap (drop + create). **Jangan** jalankan ulang di production yang sudah
berisi data — untuk perubahan berikutnya buat migration baru.

`0003_audit_hardening.sql` menambah index `idx_orders_status_paid (status, paid_at)` dan kolom
`app_settings.open_time`/`close_time` (jam operasional, default `07:00`/`15:30`). `ALTER TABLE
... ADD COLUMN` tidak idempoten di D1: jalankan **sekali** per database. Untuk database lama yang
sudah punya kolom tersebut, lewati file ini (statement akan gagal dan aman untuk tidak diulang).

Di lokal cukup `pnpm db:migrate:local` (menjalankan `0001` lalu `0003`).

### 3.3 Set secret

```bash
# wajib
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # salin hasilnya
pnpm exec wrangler secret put JWT_SECRET
pnpm exec wrangler secret put ENVIRONMENT            # isi: production

# opsional — notifikasi Telegram
pnpm exec wrangler secret put TELEGRAM_BOT_TOKEN
pnpm exec wrangler secret put TELEGRAM_CHAT_ID
pnpm exec wrangler secret put TELEGRAM_TOPIC_ORDER     # mis. 3
pnpm exec wrangler secret put TELEGRAM_TOPIC_SECURITY  # mis. 4
pnpm exec wrangler secret put TELEGRAM_TOPIC_ADMIN     # mis. 5

# opsional
pnpm exec wrangler secret put IMAGE_ALLOWED_DOMAINS
```

Catatan: `wrangler.jsonc` tidak memuat `vars`; `ENVIRONMENT` sengaja hanya lewat `.dev.vars`
(lokal) dan secret (production) agar tidak ter-deploy sebagai `development`. Nama merek adalah
konstanta di `packages/shared`, bukan env var.
Environment divalidasi di **setiap** request `/api/*`; bila `JWT_SECRET`/`ENVIRONMENT` salah,
semua endpoint mengembalikan 500 generik (detail ada di log).

### 3.4 Buat akun admin

```bash
node scripts/create-admin.mjs admin        # password diminta lewat prompt (tidak masuk shell history)
# alternatif non-interaktif: set env KOPERASI_ADMIN_PASSWORD lebih dulu (jangan simpan di repo),
# atau kirim password lewat stdin (mis. dari password manager).
# perintah itu mencetak satu statement SQL INSERT OR REPLACE
pnpm exec wrangler d1 execute koperasi_db --remote --command "<SQL yang dicetak>"
```

Ganti password setelah login pertama lewat menu **Pengaturan → Ganti password**.

### 3.5 Build & deploy

```bash
pnpm build       # build React ke apps/web/dist
pnpm deploy      # build ulang + wrangler deploy
```

`apps/web/public/_headers` ikut tersalin ke `apps/web/dist/_headers` saat build; file itu yang
memasang CSP/HSTS/X-Frame-Options untuk dokumen HTML dan aturan cache aset. Jangan menambah header
dokumen lewat dashboard Cloudflare tanpa memperbarui file tersebut.

Setelah deploy, buka `https://koperasi-twosra.<subdomain>.workers.dev`.

### 3.6 Isi pengaturan awal (wajib)

1. Login ke `/admin/login`.
2. Buka **Pengaturan**.
3. Tempel **string QRIS statis** koperasi (ambil dari aplikasi merchant/bank), tekan **Validasi**.
   Pastikan nama merchant muncul dan statusnya `static`.
4. Opsional: unggah foto QRIS untuk tampilan dan isi nomor WA admin.
5. Pastikan saklar **Toko buka** aktif.

Tanpa string QRIS, checkout akan ditolak dengan `PAYMENT_NOT_CONFIGURED`. Ini disengaja.

## 4. Deploy Rutin (perubahan kode)

```bash
pnpm install
pnpm typecheck && pnpm test && pnpm lint && pnpm format:check
pnpm deploy
```

`pnpm deploy` menjalankan `pnpm build` lalu `wrangler deploy`. Tidak ada langkah database otomatis.
Perubahan skema dilakukan manual dan terkontrol.

Gate yang sama juga dijalankan CI (`.github/workflows/ci.yml`) pada push ke `main` dan pull request.

## 5. CI & Deployment via GitHub Actions

Repo sudah punya CI dasar `.github/workflows/ci.yml` (push ke `main` + pull request):
`pnpm install --frozen-lockfile`, `typecheck`, `test`, `lint`, `format:check`, `build`.
Workflow itu **tidak** melakukan deploy.

Deploy otomatis bersifat opsional. Bila ingin menerbitkan setiap push ke `main`, tambahkan
`.github/workflows/deploy.yml`:

```yaml
name: Deploy
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 12.4.2 }
      - uses: actions/setup-node@v4
        with: { node-version: 22.12, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm typecheck && pnpm test && pnpm lint && pnpm format:check
      - run: pnpm build
      - uses: cloudflare/wrangler-action@v3
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

Secret `CLOUDFLARE_API_TOKEN` dibuat di dashboard Cloudflare (template "Edit Cloudflare Workers").
Jangan lupa set secret Worker sekali secara manual (§3.3) — GitHub Actions tidak mengelolanya.

## 6. Custom Domain

1. Cloudflare Dashboard → Workers & Pages → `koperasi-twosra` → **Settings → Domains & Routes**
2. **Add custom domain**, mis. `koperasi.sekolah.sch.id`
3. Pastikan DNS dikelola Cloudflare (record otomatis dibuat)
4. Tidak perlu mengatur CORS: UI dan API selalu satu origin, sehingga CSRF Origin check bekerja
   tanpa konfigurasi tambahan. Jangan menaruh frontend di domain berbeda dari Worker.

## 7. Verifikasi Pasca-Deploy

```bash
# health
curl -s https://<domain>/api/health

# header dokumen HTML (harus menampilkan CSP, X-Frame-Options: DENY, HSTS)
curl -sI https://<domain>/ | findstr /i "content-security-policy x-frame-options strict-transport"

# katalog kosong/berisi
curl -s https://<domain>/api/products | head -c 400

# status toko
curl -s https://<domain>/api/store
```

Checklist manual:

- [ ] halaman `/` tampil dan katalog termuat
- [ ] `/admin/login` bisa login
- [ ] pengaturan QRIS tervalidasi dan pratinjau QR muncul
- [ ] checkout uji menghasilkan QRIS dengan nominal + kode unik
- [ ] scan QR dari aplikasi bank menampilkan nominal yang sama
- [ ] unggah bukti berhasil, status menjadi `MENUNGGU_VERIFIKASI`
- [ ] admin approve → status `DIBAYAR`, stok berkurang
- [ ] tandai `SUDAH_DIAMBIL`, lalu buka `/verifikasi/<token>`
- [ ] notifikasi Telegram masuk ke topic yang benar (bila diaktifkan)

## 8. Operasional Harian

| Tugas                    | Cara                                                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verifikasi antrean bukti | `/admin` → antrean verifikasi → periksa → approve/reject                                                                                             |
| Tutup sementara pesanan  | `/admin/pengaturan` → matikan **Toko buka**, isi catatan                                                                                             |
| Tambah/ubah produk       | `/admin/produk`                                                                                                                                      |
| Lihat pendapatan         | `/admin/statistik` (hanya pesanan `DIBAYAR`)                                                                                                         |
| Ekspor laporan           | tombol CSV di `/admin/pesanan`; laporan PDF memuat semua pesanan pada rentang (maks. 50 halaman ≈ 5.000 transaksi, di atas itu ditolak dengan pesan) |
| Ganti password admin     | `/admin/pengaturan` (semua sesi berakhir, login ulang)                                                                                               |
| Rotasi JWT               | `wrangler secret put JWT_SECRET` → semua sesi lama otomatis tidak valid                                                                              |

## 9. Rollback

```bash
# daftar deployment
wrangler deployments list

# rollback ke deployment sebelumnya
wrangler rollback [deployment-id]
```

Rollback **tidak** memutar balik perubahan database. Karena itu:

- perubahan skema harus kompatibel mundur (tambahkan kolom, jangan hapus langsung);
- backup D1 sebelum migration besar:
  ```bash
  pnpm exec wrangler d1 export koperasi_db --remote --output=backup-2026-12-12.sql
  ```

## 10. Backup & Retensi

- **D1**: ekspor mingguan `wrangler d1 export` simpan di penyimpanan aman.
- **R2**: Object Lifecycle `proofs-180d` menghapus objek bukti setelah 180 hari
  (perintah di §3.1). Sistem **tidak** menghapus objek bukti dari kode aplikasi; sesuaikan
  `--expire-days` bila kebijakan pengurus berbeda, dan jangan hapus bukti untuk pesanan yang
  masih disengketakan sebelum lifecycle berjalan.
- **Audit log**: dipangkas otomatis oleh cron setelah 90 hari.

## 11. Biaya & Kuota (perkiraan)

Untuk koperasi sekolah dengan puluhan transaksi/hari, komponen utama umumnya masih masuk free
tier: Workers 100rb request/hari, D1 5 juta baris dibaca/hari, R2 10 GB. Ini perkiraan — kuota
Cloudflare bisa berubah dan `observability` dapat memengaruhi biaya; verifikasi di dashboard
**Workers & Pages → Metrics**, **D1 → Metrics**, dan halaman pricing sebelum menjanjikan gratis.
Yang paling cepat tumbuh adalah R2 karena foto bukti; lifecycle 180 hari (§3.1/§10) menahan
pertumbuhannya.

## 12. Troubleshooting

| Gejala                                          | Penyebab umum                           | Solusi                                                                                                              |
| ----------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `Environment validation failed: JWT_SECRET ...` | secret belum di-set                     | `pnpm exec wrangler secret put JWT_SECRET`                                                                          |
| `JWT_SECRET masih memakai nilai contoh`         | secret disalin dari `.dev.vars.example` | buat nilai acak baru lalu `wrangler secret put JWT_SECRET` (nilai contoh ≥32 karakter tetapi ditolak di production) |
| checkout `PAYMENT_NOT_CONFIGURED`               | string QRIS kosong                      | isi di Pengaturan → Validasi → Simpan                                                                               |
| checkout `STORE_CLOSED`                         | toko ditutup                            | nyalakan **Toko buka**                                                                                              |
| QRIS discan tapi nominal tidak muncul           | string QRIS yang diisi sudah dinamis    | gunakan QRIS **statis** (tag 01 = 11)                                                                               |
| unggah bukti 413                                | file > 3 MB                             | minta siswa kompres / gunakan screenshot                                                                            |
| bukti 422                                       | MIME tidak cocok dengan isi file        | pastikan file benar-benar JPG/PNG/WebP                                                                              |
| `429` saat checkout massal                      | batas tulis per IP 60/10 menit          | sesuai kebijakan; pantau antrean, pisahkan jaringan, atau tinjau `RATE_LIMITS`                                      |
| admin logout sendiri                            | login di perangkat lain                 | perilaku normal (single session)                                                                                    |
| login admin gagal di http://127.0.0.1           | cookie `Secure` ditolak browser         | buka lewat `http://localhost:8787`                                                                                  |
| aset 404 setelah deploy                         | `pnpm build` belum jalan                | jalankan `pnpm deploy` (bukan `wrangler deploy` saja)                                                               |
