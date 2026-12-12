# Panduan Deploy — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-12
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

### 3.2 Jalankan skema database

```bash
pnpm exec wrangler d1 execute koperasi_db --remote --file=migrations/0001_init.sql
```

Skema ini bersifat bootstrap (drop + create). **Jangan** jalankan ulang di production yang sudah
berisi data — untuk perubahan berikutnya buat migration baru.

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
pnpm exec wrangler secret put INTERNAL_WEBHOOK_KEY   # hanya bila ada pemanggil non-browser
```

Catatan: `vars` di `wrangler.jsonc` (mis. `APP_NAME`) bukan secret dan bisa diedit langsung.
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

## 5. Deployment via GitHub Actions (opsional; repo saat ini tanpa CI)

CI otomatis sengaja dihapus agar repo ringan. Bila ingin mengaktifkannya lagi, buat
`.github/workflows/deploy.yml` dengan gate yang sama seperti lokal:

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
        with: { version: 12 }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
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
- **R2**: aktifkan Object Lifecycle untuk menghapus bukti bayar lama (mis. > 180 hari) setelah
  tidak diperlukan; jangan hapus bukti untuk pesanan yang masih bisa disengketakan.
  Sistem **tidak** menghapus objek bukti secara otomatis (kebijakan retensi belum diputuskan).
- **Audit log**: dipangkas otomatis oleh cron setelah 90 hari.

## 11. Biaya & Kuota (perkiraan)

Untuk koperasi sekolah dengan puluhan transaksi/hari, komponen utama umumnya masih masuk free
tier: Workers 100rb request/hari, D1 5 juta baris dibaca/hari, R2 10 GB. Ini perkiraan — kuota
Cloudflare bisa berubah dan `observability` dapat memengaruhi biaya; verifikasi di dashboard
**Workers & Pages → Metrics**, **D1 → Metrics**, dan halaman pricing sebelum menjanjikan gratis.
Yang paling cepat tumbuh adalah R2 karena foto bukti; atur lifecycle bila perlu.

## 12. Troubleshooting

| Gejala                                          | Penyebab umum                        | Solusi                                                                            |
| ----------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------- |
| `Environment validation failed: JWT_SECRET ...` | secret belum di-set                  | `wrangler secret put JWT_SECRET`                                                  |
| checkout `PAYMENT_NOT_CONFIGURED`               | string QRIS kosong                   | isi di Pengaturan → Validasi → Simpan                                             |
| checkout `STORE_CLOSED`                         | toko ditutup                         | nyalakan **Toko buka**                                                            |
| QRIS discan tapi nominal tidak muncul           | string QRIS yang diisi sudah dinamis | gunakan QRIS **statis** (tag 01 = 11)                                             |
| unggah bukti 413                                | file > 3 MB                          | minta siswa kompres / gunakan screenshot                                          |
| bukti 422                                       | MIME tidak cocok dengan isi file     | pastikan file benar-benar JPG/PNG/WebP                                            |
| `429` saat banyak siswa checkout                | rate limit per IP (NAT sekolah)      | sementara: minta siswa pakai jaringan seluler; kebijakan limit menunggu keputusan |
| admin logout sendiri                            | login di perangkat lain              | perilaku normal (single session)                                                  |
| login admin gagal di http://127.0.0.1           | cookie `Secure` ditolak browser      | buka lewat `http://localhost:8787`                                                |
| aset 404 setelah deploy                         | `pnpm build` belum jalan             | jalankan `pnpm deploy` (bukan `wrangler deploy` saja)                             |
