# Decisions (ADR Ringkas)

## Metadata

- Last updated: 2026-12-12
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

**Konsekuensi.** Total antar pesanan aktif dijamin berbeda bahkan saat checkout bersamaan. Biaya:
total jadi tidak bulat (wajar untuk QRIS), dan butuh retry bila index bentrok.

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

**Keputusan.** Tabel `rate_limit_windows` dengan `INSERT ... ON CONFLICT DO UPDATE`.

**Konsekuensi.** Berlaku lintas isolate, tanpa infra tambahan. Biaya: satu write per request yang
kena limit; tidak secepat DO di trafik sangat tinggi (tidak relevan di sini).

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

**Keputusan.** Unit test logika murni (QRIS, kode unik, crypto, CSV, magic bytes) + checklist manual
untuk alur HTTP/D1.

**Konsekuensi.** Test cepat dan stabil di CI. Biaya: regresi pada query D1/route tidak tertangkap
otomatis; mitigasi lewat checklist `docs/TESTING.md`.

---

## D-014 — Tidak ada refund otomatis

**Konteks.** Tanpa gateway, refund berarti transfer balik manual dari pengurus.

**Keputusan.** Sistem tidak menyediakan alur refund. Pesanan `DIBAYAR` tidak bisa dibatalkan/ditolak
dari UI.

**Konsekuensi.** Tidak ada risiko salah refund otomatis. Biaya: jejak refund ada di luar sistem;
catat manual di buku kas koperasi.
