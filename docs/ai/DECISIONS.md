# Decisions (ADR Ringkas)

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: alasan desain yang tidak boleh diubah tanpa berpikir ulang

Format: **Keputusan — Konteks — Konsekuensi**. Nomor dipakai untuk rujukan di diskusi/issue.

---

## D-001 — Verifikasi pembayaran manual, bukan gateway

**Konteks.** Pakasir (payment gateway v1) nonaktif. Mengganti ke gateway lain hanya memindahkan
risiko ketergantungan yang sama.

**Keputusan.** QRIS dinamis dibuat sendiri dari string QRIS statis koperasi; pembayaran diverifikasi
manual oleh admin dari bukti foto.

**Konsekuensi.** Tidak ada fee, tidak ada webhook/polling, tidak ada ketergantungan pihak ketiga.
Biaya: admin punya pekerjaan harian verifikasi, dan pembayaran tidak langsung terkonfirmasi.

---

## D-002 — Pesanan dibuat saat checkout (order-first)

**Konteks.** Alur manual butuh objek yang bisa ditempeli bukti bayar dan masuk antrean admin.
V1 membuat order baru setelah payment tervalidasi, sehingga tidak ada tempat menempelkan bukti.

**Keputusan.** `orders` dibuat saat checkout dengan status `MENUNGGU_PEMBAYARAN`. Tabel
`checkout_sessions` dilebur ke `orders`.

**Konsekuensi.** Satu state machine, satu tabel, jauh lebih sedikit kode. Biaya: semua laporan harus
memfilter `DIBAYAR`, karena baris order kini ada sejak awal.

---

## D-003 — Nominal unik Rp1–Rp99 + index unik parsial

**Konteks.** Admin mencocokkan mutasi rekening/QRIS secara manual. Dua pesanan dengan nominal sama
sangat mudah tertukar.

**Keputusan.** Tambahkan kode acak 1–99 ke subtotal, dan pasang
`CREATE UNIQUE INDEX ... WHERE status IN ('MENUNGGU_PEMBAYARAN','MENUNGGU_VERIFIKASI')`.

**Konsekuensi.** Total antar pesanan berstatus `MENUNGGU_*` dijamin berbeda bahkan saat checkout
bersamaan. Biaya: total jadi tidak bulat (wajar untuk QRIS), dan butuh retry bila index bentrok.

**Catatan implementasi (2026-12-12).** Predicate index hanya mencakup dua status. `DITOLAK` tetap
menahan stok dan tetap dihitung saat alokasi kode unik lewat query aplikasi
(`getUsedActiveTotals`), jadi jaminan nomor unik untuk `DITOLAK` bergantung pada query itu, bukan
index. Perluasan predicate ke `DITOLAK` diputuskan **tidak** dibuat (tanpa migration `0003`);
jaminan dipertahankan di query aplikasi dan dikunci test regresi (`orders-query.test.ts`).

---

## D-004 — Bukti bayar di R2 prefix privat

**Konteks.** V1 menyajikan seluruh objek `IMG_BUCKET` lewat `/api/images/:key` tanpa otorisasi —
risiko kebocoran data.

**Keputusan.** Satu bucket dengan prefix `products/`, `qris/`, `proofs/`; hanya `products/` dan
`qris/` yang punya route publik. `proofs/` hanya lewat route yang memeriksa token pesanan/sesi admin.

**Konsekuensi.** Tidak ada URL publik permanen untuk bukti. Biaya: frontend harus mengambil bukti
via `fetch` ber-kredensial, bukan `<img src>` biasa.

---

## D-005 — Verifikasi punya jendela 24 jam sendiri

**Konteks.** Kalau masa berlaku pembayaran (120 menit) juga menjadi batas verifikasi, stok bisa
lepas saat admin belum sempat mengecek bukti yang sudah diunggah.

**Keputusan.** Saat bukti diunggah, `expires_at` menjadi `now + 24 jam` dan reservasi ikut
diperpanjang.

**Konsekuensi.** Stok tertahan maksimal 24 jam per pesanan menunggu verifikasi. Biaya: bila admin
lalai, stok baru kembali setelah 24 jam.

---

## D-006 — Approve idempotent-safe dalam satu batch

**Konteks.** Admin bisa menekan approve dua kali (double click, dua tab). Menambah stok minus atau
memotong stok dua kali adalah kerusakan data yang mahal.

**Keputusan.** `DB.batch()` dengan urutan: insert review (dijaga `EXISTS status='MENUNGGU_VERIFIKASI'`),
CAS update status, potong stok (dijaga `EXISTS reservasi RESERVED`), konsumsi reservasi. Setelah batch,
`results[0].meta.changes === 0` → `409`.

**Konsekuensi.** Approve ganda tidak berefek dan dilaporkan sebagai konflik. Biaya: urutan statement
dalam batch menjadi bagian dari kontrak dan tidak boleh diacak.

---

## D-007 — Reject tidak melepas reservasi

**Konteks.** Penolakan hampir selalu berarti "bukti kurang jelas", bukan "pesanan batal". Melepas
stok segera membuat siswa kehilangan barang hanya karena foto buram.

**Keputusan.** `DITOLAK` tetap menahan stok sampai `expires_at` (24 jam) agar siswa bisa unggah ulang
(maksimal 5×).

**Konsekuensi.** Stok bisa tertahan lebih lama. Diminimalkan dengan batas unggahan dan masa 24 jam.

---

## D-008 — Rate limit berbasis D1, bukan Durable Object

**Konteks.** V1 memakai DO + fallback in-memory. DO menambah class, migration, dan konfigurasi
untuk manfaat kecil pada beban puluhan transaksi/hari.

**Keputusan.** Tabel `rate_limit_windows` dengan `INSERT ... ON CONFLICT DO UPDATE`. Kunci per
namespace: tulis/administratif = IP; baca = `IP + token` (`order-read`/`verify-read`). Nilai:
`order-create` 60/10 mnt, `proof-upload` 30/10 mnt, `admin-login` 8/15 mnt, `admin-mutate` 240/10
mnt, `image-optimize` 60/10 mnt, `order-read`/`verify-read` 120/10 mnt.

**Konsekuensi.** Berlaku lintas isolate, tanpa infra tambahan. Respons `429` menyertakan header
`Retry-After` (detik) selain `retry_after_seconds` di body. Biaya: satu write per request yang kena
limit; tidak secepat DO di trafik sangat tinggi (tidak relevan di sini).

---

## D-009 — PBKDF2 WebCrypto, bukan bcryptjs

**Konteks.** Workers membatasi PBKDF2 maksimal 100.000 iterasi, tapi itu masih aman dan tidak butuh
dependency. `bcryptjs` menambah ~30 KB dan hanya tersedia lewat kompatibilitas Node.

**Keputusan.** PBKDF2-SHA256 100.000 iterasi, salt 16 byte, format `pbkdf2$sha256$100000$<salt>$<hash>`.

**Konsekuensi.** Nol dependency password, konsisten di Worker dan skrip Node. Biaya: bila suatu saat
pindah ke luar Workers, format harus tetap dipertahankan atau lakukan rehash bertahap.

---

## D-010 — Monorepo pnpm + satu Worker

**Konteks.** Frontend butuh build step (React/Vite); backend adalah Worker. Alternatifnya dua
project terpisah dengan konfigurasi ganda.

**Keputusan.** Satu repo, satu Worker: `/api/*` ke Hono, sisanya aset statis hasil build dengan
fallback SPA. `packages/shared` dipakai bersama.

**Konsekuensi.** Deploy tunggal (`pnpm deploy`), kontrak tipe tidak pernah melenceng. Biaya: build
frontend wajib sebelum deploy; repo sedikit lebih berlapis.

---

## D-011 — TypeScript 6.0.x, bukan 7.x

**Konteks.** TypeScript 7 (port native) sudah rilis, tetapi `typescript-eslint` 8.x (terbaru)
mensyaratkan `typescript < 6.1.0`.

**Keputusan.** Pakai TypeScript 6.0.x agar lint tetap berfungsi penuh; TypeScript 7 ditunda sampai
tooling mendukung.

**Konsekuensi.** Typecheck stabil dan lint jalan. Biaya: bukan versi paling baru. Tinjau ulang saat
`typescript-eslint` mendukung TS 7.

---

## D-012 — Tailwind CSS 4 CSS-first + font self-hosted

**Konteks.** CSP ketat tidak boleh memuat CDN font/script. Desain harus bisa di-retheme dari satu tempat.

**Keputusan.** Tailwind 4 dengan `@theme` di satu file token; font Plus Jakarta Sans, Bricolage
Grotesque, dan JetBrains Mono di-bundle lewat `@fontsource-variable`.

**Konsekuensi.** Tidak ada request eksternal, aman terhadap CSP, tema bisa diubah satu file. Biaya:
aset font ikut bundle (~3 file woff2) dan harus di-preload agar tidak FOUT parah.

---

## D-013 — Test unit murni, tanpa pool-workers

**Konteks.** `@cloudflare/vitest-pool-workers` 0.23 butuh Vitest 4.x; proyek memakai 5.x.

**Keputusan.** Unit test logika murni (QRIS, kode unik, crypto, CSV, magic bytes, format) + wiring
HTTP dengan D1 palsu + checklist manual untuk D1 nyata, R2, dan browser.

**Konsekuensi.** Test cepat dan stabil, sehingga CI (`.github/workflows/ci.yml`) bisa menjalankan
gate lengkap (`typecheck`, `test`, `lint`, `format:check`, `build`) pada push `main` dan PR. Regresi
pada D1 nyata/R2/browser tetap tidak tertangkap otomatis; mitigasi lewat checklist
`docs/TESTING.md` dan `pnpm smoke:e2e`.

---

## D-014 — Tidak ada refund otomatis

**Konteks.** Tanpa gateway, refund berarti transfer balik manual dari pengurus.

**Keputusan.** Sistem tidak menyediakan alur refund. Pesanan `DIBAYAR` tidak bisa dibatalkan/ditolak
dari UI.

**Konsekuensi.** Tidak ada risiko salah refund otomatis. Biaya: jejak refund ada di luar sistem;
catat manual di buku kas koperasi.

---

## D-015 — Header keamanan dokumen HTML lewat `_headers`

**Konteks.** CSP dan header keamanan yang dipasang Worker hanya berlaku untuk `/api/*`; dokumen HTML
dan aset statis dilayani Cloudflare Assets di luar jalur Hono.

**Keputusan.** Tambahkan `apps/web/public/_headers` berisi CSP `default-src 'self'` (dengan
`script-src 'self'` dan `style-src 'self' 'unsafe-inline'`), `X-Frame-Options: DENY`, HSTS,
Referrer-Policy, Permissions-Policy, COOP, dan nosniff, plus aturan cache untuk `/assets/*`,
`/images/*`, `/sounds/*`, dan `/`.

**Konsekuensi.** Halaman SPA kini punya CSP nyata. Jangan menghapus/melonggarkannya tanpa analisis.
Biaya: kebutuhan aset eksternal baru harus tercermin di `_headers`; `_headers` wajib ikut build
frontend (`apps/web/public`).

---

## D-016 — Mutasi frontend tanpa retry otomatis + skema pesanan strict

**Konteks.** Retry otomatis pada mutasi non-idempoten bisa menghasilkan pesanan/unggahan ganda saat
respons hilang di jaringan. Sebelumnya field asing seperti `total` dari browser diabaikan skema.

**Keputusan.** `queryClient` memakai `retry: false` untuk semua mutations (query biasa tetap punya
aturan retry sendiri), dan `createOrderSchema` memakai `.strict()` sehingga field asing ditolak
`422 VALIDATION_ERROR`; `override_mismatch` wajib boolean JSON asli (string `"false"` tidak
di-coerce).

**Konsekuensi.** Tidak ada duplikasi akibat retry dan field palsu tidak lagi lolos diam-diam. Biaya:
klien yang mengirim field tambahan menerima `422`; perubahan kontrak harus disosialisasikan dan
jangan dilonggarkan tanpa alasan.

---

## D-017 — Rate limit per IP untuk tulis, `IP + token` untuk baca

**Konteks.** Semua siswa sekolah keluar lewat satu NAT/Wi-Fi yang sama. Kunci per-IP murni membuat
siswa saling mengunci pada endpoint baca (status pesanan, verifikasi publik) ketika satu kelas
membuka tautan bersamaan.

**Keputusan.** Namespace tulis/administratif dikunci per IP dengan batas lebih longgar
(`order-create` 60/10 mnt, `proof-upload` 30/10 mnt, `admin-login` 8/15 mnt, `admin-mutate` 240/10
mnt). Namespace baca dikunci `IP + token` (`order-read` untuk pesanan, `verify-read` untuk
verifikasi) dengan batas 120/10 mnt. `image-optimize` tetap 60/10 mnt per IP.

**Konsekuensi.** Siswa di balik NAT tidak saling mengunci saat membaca, sementara spam pembuatan
pesanan/unggahan tetap dibatasi. Biaya: token bocor dapat dipakai untuk menghabiskan kuota bucket
token itu sendiri; `RATE_LIMITS` dan kunci tidak boleh diubah tanpa mempertimbangkan NAT sekolah &
rotasi IPv6.

---

## D-018 — Hapus bypass CSRF `x-internal-key`

**Konteks.** Dulu ada bypass header `x-internal-key` + secret `INTERNAL_WEBHOOK_KEY` untuk pemanggil
non-browser. Kenyataannya tidak ada pemanggil mutating non-browser: cron berjalan internal di
Worker dan tidak memanggil HTTP.

**Keputusan.** Bypass dihapus dari `middleware/csrf.ts`; `INTERNAL_WEBHOOK_KEY` dihapus dari tipe
binding dan `.dev.vars.example`. Semua request mutating wajib lolos `Origin`/`Referer` yang sama
dengan origin request.

**Konsekuensi.** Permukaan serangan/rahasia berkurang dan CSRF tidak bisa dilewati dengan header.
Biaya: bila suatu saat ada integrasi server-to-server mutating, ia harus lewat origin yang sah atau
mekanisme baru yang dianalisis, bukan secret bypass.

---

## D-019 — CI minimal GitHub Actions

**Konteks.** Gate kualitas sebelumnya manual; regresi bisa lolos sampai deploy. Repo dikelola satu
tim kecil sehingga CI harus murah dan cepat.

**Keputusan.** `.github/workflows/ci.yml` berjalan pada push `main` dan pull request: pnpm 12.4.2,
Node 22.12, `pnpm install --frozen-lockfile`, lalu `typecheck`, `test`, `lint`, `format:check`, dan
`build`. Smoke test E2E tetap manual karena butuh Worker + D1 lokal.

**Konsekuensi.** Setiap push/PR diverifikasi dengan gate yang sama seperti `AGENTS.md` §8. Jangan
menghapus/menonaktifkan workflow ini; biaya: waktu tunggu CI di setiap push dan kebutuhan menjaga
lockfile tetap bisa `--frozen-lockfile`.

---

## D-020 — Optimasi gambar eksternal lewat `/api/image-optimize`

**Konteks.** Gambar produk boleh berupa URL eksternal. Memuat URL asli langsung membuat ukuran
gambar tidak terkendali, membocorkan referrer, dan melewati cache/optimasi Worker.

**Keputusan.** `apps/web/src/lib/image.ts` mengubah `http(s)` menjadi `/api/image-optimize?...`, dan
`ProductImage` memakainya di katalog, keranjang, serta tabel produk admin dengan fallback ke URL
asli (`onError`) bila optimizer menolak (domain tidak di allowlist, SVG, terlalu besar).

**Konsekuensi.** Ukuran gambar lebih kecil dan domain tetap dibatasi allowlist + proteksi SSRF.
Biaya: butuh `IMAGE_ALLOWED_DOMAINS` yang benar; gambar dari domain baru harus ditambahkan lewat
pengaturan, bukan menonaktifkan fallback/allowlist.

---

## D-021 — Hardening hasil audit lanjutan (tanpa mengubah aturan bisnis)

**Konteks.** Audit menyeluruh menemukan beberapa celah kecil yang tidak memerlukan keputusan
produk: validasi tanggal yang bisa menghasilkan `500`, wildcard `LIKE` yang tidak di-escape,
`Content-Type` sumber gambar yang dipercaya sendirian, token sampah yang tetap menulis baris
rate limit, guard reservasi yang bisa memperpanjang stok melebihi masa pesanan, dan kegagalan
potong stok yang senyap.

**Keputusan.**

1. `isoDateSchema` memvalidasi tanggal kalender (`isValidIsoDate`), bukan hanya regex.
2. Pencarian admin memakai `LIKE ? ESCAPE '\'` dengan `%`/`_`/`\` di-escape.
3. `/api/image-optimize` memeriksa magic bytes isi gambar; `Content-Type` sumber tidak dipercaya.
4. Token pesanan/verifikasi divalidasi bentuknya sebelum rate limit (404), tanpa menambah bypass
   atau mengubah kunci/limit `RATE_LIMITS`.
5. `extendReservationsStmt` dijaga `orders.status='MENUNGGU_VERIFIKASI'` **dan** `orders.expires_at`
   yang baru, sehingga balapan unggahan tidak memperpanjang reservasi sendirian.
6. Guard immutability produk dihitung ulang di dalam SQL `UPDATE` (bukan dari nilai baca sebelumnya).
7. Approve yang gagal memotong stok menulis audit `ORDER_APPROVE_STOCK_MISMATCH` + alert Telegram
   `Security`; transaksi tetap commit dan koreksi stok dilakukan manual.
8. `JWT_SECRET` dengan nilai contoh ditolak saat `ENVIRONMENT=production`.
9. CSV meng-escape sel yang berpotensi formula (`=`, `+`, `-`, `@`, tab, CR).
10. Frontend: unduhan QR/CSV tidak me-revoke object URL sebelum unduhan, unggahan bukti me-reset
    input saat gagal, `has-modal` dihitung referensi, tombol simpan pengaturan dipisah per kartu,
    validasi nama domain gambar tidak menolak saat policy belum termuat.

**Konsekuensi.** Tidak ada perubahan kontrak status pesanan, stok, atau rate limit. Biaya: beberapa
test baru untuk mengunci perilaku (lihat hitungan test di `docs/TESTING.md`), dan catatan risiko
yang masih terbuka (ekspor CSV tanpa batas, koreksi stok manual) tercatat di
`docs/ai/CURRENT_STATE.md` §4.

---

## D-022 — Migration `0003`: index statistik + jam operasional sebagai setting

**Konteks.** Query statistik/ekspor memfilter `status='DIBAYAR'` sekaligus rentang `paid_at` dan
mengurutkan `paid_at DESC` tanpa index yang cocok, sehingga SQLite memindai semua baris lunas.
Sementara itu copy "jam operasional" di UI hardcoded dan bertentangan dengan slot pengambilan
`15:00–15:30`.

**Keputusan.** Buat `migrations/0003_audit_hardening.sql` berisi
`CREATE INDEX idx_orders_status_paid ON orders(status, paid_at)` dan dua kolom baru di
`app_settings`: `open_time`/`close_time` (default `07:00`/`15:30`). Jam operasional hanya dipakai
untuk teks tampilan; **bukan** pembatas checkout (penutupan pesanan tetap `store_open`, slot tetap
dari `PICKUP_SLOTS`).

**Konsekuensi.** `pnpm db:migrate:local`/`db:migrate:remote` sekarang menjalankan `0001` lalu
`0003`. `ALTER TABLE ... ADD COLUMN` tidak idempoten di D1, jadi migration ini sekali jalan per
database. Biaya: instalasi baru wajib menjalankan kedua file (didokumentasikan di `DEPLOY.md`).

---

## D-023 — `APP_NAME` dibiarkan sebagai env var (didokumentasikan apa adanya)

**Konteks.** `APP_NAME` dideklarasikan sebagai env var dan dikirim sebagai `app_name` pada
`GET /api/store`, tetapi frontend tidak membacanya (merek hardcoded di layout dan `index.html`).
Ada dua pilihan: mengimplementasikan rebranding lewat env var, atau menghapus env yang tidak
berpengaruh.

**Keputusan.** **Dibiarkan**: `APP_NAME` tetap env var dan tetap menjadi sumber `app_name` pada
`GET /api/store`; klaim di dokumentasi diselaraskan (README menandai bahwa UI belum membacanya).

**Konsekuensi.** Kontrak API tetap stabil dan tidak ada perubahan env untuk operator. Biaya: env
`APP_NAME` tidak mengubah tampilan sampai copy UI disentuh; rebranding tetap pekerjaan kode.

---

## D-024 — Cache publik singkat untuk katalog `/api/products`

**Konteks.** Semua respons JSON `/api/*` memakai `no-store`, termasuk katalog yang bukan data
pesanan. Setiap refresh katalog di NAT sekolah berarti satu query produk + subquery reservasi per
baris.

**Keputusan.** Khusus `GET /api/products`, pasang
`Cache-Control: public, max-age=15, stale-while-revalidate=30`. Endpoint berisi data pesanan tetap
`no-store` (aturan tidak berubah).

**Konsekuensi.** Beban D1 katalog turun dan halaman terasa lebih cepat; `available_stock` bisa
terbaca basi maksimal ±15 detik. Server tetap menghitung ulang harga/stok saat checkout, jadi
tidak ada risiko oversell dari cache.

---

## D-025 — Skema bersarang strict + filter rentang ekspor CSV

**Konteks.** Root `createOrderSchema` sudah strict, tetapi objek bersarang (`customer`) dan
`approvePaymentSchema` masih mengabaikan field asing. Ekspor CSV juga selalu memuat seluruh
pesanan lunas tanpa cara mempersempit.

**Keputusan.** `customerInputSchema` dan `approvePaymentSchema` memakai `.strict()`; field asing
di dalamnya ditolak `422`. `GET /api/admin/orders/export.csv` menerima `from`/`to` opsional
(WIB), dan UI mengirimnya hanya bila admin mengisi filter tanggal (tanpa filter = perilaku lama,
semua pesanan lunas).

**Konsekuensi.** Kontrak validasi seragam dan ekspor bisa dipersempit sesuai laporan. Biaya:
klien yang mengirim field tambahan di dalam `customer`/approve menerima `422`; perlu
disosialisasikan bila ada integrator lain.

---

## D-026 — Target sentuh 44px di ponsel

**Konteks.** `DESIGN.md` menetapkan target sentuh ≥44×44px, sedangkan `Button`/`IconButton`/
`Tabs`/`Pagination`/stepper berukuran 32–40px — kontrol utama siswa di HP.

**Keputusan.** Kontrol tersebut memakai 44px di viewport kecil dan tetap rapat (36–40px) di
`sm`/desktop lewat kelas responsif. Density desktop tidak berubah.

**Konsekuensi.** Lebih kecil kemungkinan salah tekan di HP sekolah. Biaya: header/baris sedikit
lebih tinggi di ponsel; perlu dicek ulang bila ada komponen baru.
