# Migrasi v1 → v2: dari Payment Gateway ke Verifikasi Manual

## Metadata

- Last updated: 2026-12-12
- Owner: Tim Koperasi TWOSRA
- Scope: konteks historis & perbandingan perilaku v1 vs v2

Dokumen ini menjelaskan **apa yang berubah, mengapa, dan apa risikonya**. Untuk perilaku aktif,
sumber kebenaran tetap [`WORKFLOW.md`](WORKFLOW.md) dan kode terbaru.

## 1. Alasan Migrasi

Versi 1 (repo `koperasi-twosra`) bergantung pada **Pakasir** sebagai payment gateway QRIS.
Begitu penyedia itu nonaktif:

- siswa tidak bisa membuat QRIS;
- verifikasi pembayaran server-to-server berhenti;
- alur "order final hanya dibuat setelah payment tervalidasi" tidak punya pemicu;
- halaman pembayaran, polling, recovery, dan seluruh test payment menjadi mati.

Ketergantungan pada satu penyedia pihak ketiga adalah risiko operasional nyata untuk koperasi
sekolah. Solusinya bukan mencari gateway lain, melainkan **membuat alur yang tidak butuh gateway**:

- QRIS dinamis dibuat sendiri dari string QRIS statis milik koperasi;
- pembayaran diverifikasi manual oleh admin dari bukti foto yang diunggah siswa.

## 2. Ringkasan Perubahan

| Aspek            | v1 (Pakasir)                               | v2 (manual)                                                              |
| ---------------- | ------------------------------------------ | ------------------------------------------------------------------------ |
| Sumber QRIS      | API Pakasir                                | string QRIS statis koperasi → dinamis (modul `packages/qris`)            |
| Verifikasi bayar | server-to-server ke gateway                | admin memeriksa bukti foto + nominal                                     |
| Status order     | dibuat hanya setelah payment valid         | dibuat saat checkout, lalu state machine 6 status                        |
| Tabel sementara  | `checkout_sessions` + `stock_reservations` | `orders` + `stock_reservations` (sesi dilebur)                           |
| Fee gateway      | ada, memengaruhi total & laporan           | tidak ada; total = subtotal + kode unik                                  |
| Nominal unik     | tidak ada                                  | kode acak Rp1–99 + index unik parsial                                    |
| Polling frontend | adaptif 5–30 detik ke gateway              | hanya refresh status pesanan 20 detik saat menunggu verifikasi           |
| Recovery window  | 10 menit, banyak state                     | tidak ada; cukup `expires_at` + halaman status                           |
| Cancellation     | `sendBeacon` + proxy gateway               | tombol biasa sebelum ada bukti                                           |
| Frontend         | vanilla JS tanpa bundler (44 file JS)      | React 19 + TS + Vite + Tailwind 4                                        |
| Auth admin       | bcryptjs + JWT cookie, single session      | PBKDF2 (WebCrypto) + JWT cookie, single session                          |
| Rate limit       | Durable Object + fallback in-memory        | D1 fixed window (tanpa DO)                                               |
| Tabel order      | 7 tabel                                    | 9 tabel (menambah `payment_reviews`, `audit_logs`, `rate_limit_windows`) |

## 3. Yang Dihapus

Semua hal berikut **hilang sepenuhnya** dan tidak boleh dibangkitkan kembali:

- `PAKASIR_PROJECT_SLUG`, `PAKASIR_API_KEY`, dan seluruh validasi startup-nya;
- `src/services/pakasir-gateway.ts` dan empat endpoint `/api/payment/{qris,status,event,cancel}`;
- kolom `gateway_expires_at`, `gateway_status`, `gateway_total_payment`, `gateway_fee`,
  `gateway_payment_number` (lengkap dengan tabel `checkout_sessions`);
- komponen `fee` di struk, PDF, laporan, dan notifikasi Telegram;
- logika polling adaptif, mode recovery, retry `Retry-After`, koreksi clock dari header gateway,
  guard `isProcessingPayment`/`isFinalizingOrder`, cancel via `sendBeacon`;
- CSP yang mengizinkan `app.pakasir.com`;
- Durable Object `RateLimiterDurableObject` beserta migration-nya;
- dependency `bcryptjs`.

Verifikasi cepat: `grep -ri "pakasir\|gateway_" apps packages scripts migrations` harus kosong.

## 4. Yang Dipertahankan (dan Mengapa)

| Invarian                                 | Alasan masih relevan                                           |
| ---------------------------------------- | -------------------------------------------------------------- |
| Harga/total tidak dipercaya dari browser | penipuan harga tetap mungkin tanpa gateway                     |
| Stok publik = fisik − reservasi aktif    | anti-oversell tetap inti                                       |
| CSRF Origin/Referer check                | cookie admin masih dikirim browser                             |
| Sesi admin tunggal + JWT HttpOnly        | pencurian sesi tetap ancaman                                   |
| Rate limit endpoint sensitif             | login & checkout adalah target utama                           |
| Token verifikasi publik                  | struk tetap butuh anti-pemalsuan                               |
| Notifikasi Telegram                      | admin butuh sinyal cepat, sekarang termasuk "bukti baru masuk" |
| Structured logging + env validation      | operasional tetap butuh jejak                                  |
| Validasi unggahan (MIME + magic bytes)   | bukti bayar adalah input file baru yang berbahaya              |

## 5. Perubahan Skema Database

Bootstrap bersih: `migrations/0001_init.sql`. **Tidak ada migrasi otomatis dari database v1** —
data v1 memakai `payment_status` default `PAID` dan `checkout_sessions`, yang tidak setara dengan
state machine baru. Bila ingin mempertahankan riwayat penjualan lama, impor manual:

```sql
-- contoh: impor order lama sebagai DIBAYAR, tanpa item detail
INSERT INTO orders (id, lookup_token, verification_token, customer_name, customer_class,
                    wa_number, pickup_date, pickup_slot, subtotal, unique_code, total_amount,
                    status, paid_at, expires_at, created_at, updated_at)
VALUES ('LEGACY-' || old_id, 'legacy-' || old_id, 'legacy-v-' || old_id, nama, kelas, wa,
        tanggal, 'ISTIRAHAT_1', total_amount, 0, total_amount, 'DIBAYAR', created_at,
        created_at, created_at, created_at);
```

Impor seperti ini hanya untuk laporan historis; pesanan lama tidak punya bukti bayar maupun
`payment_reviews`, jadi jangan dipakai untuk audit pembayaran.

## 6. Perubahan yang Terasa bagi Operator

1. **Wajib isi string QRIS** di Pengaturan sebelum toko bisa menerima pesanan. Ini satu langkah
   setup baru yang tidak ada di v1.
2. **Admin punya pekerjaan harian baru**: memeriksa antrean bukti bayar. Targetnya < 1 menit per
   pesanan karena QRIS dinamis sudah menyamakan nominal.
3. **Tidak ada fee gateway.** Pendapatan kotor = pendapatan bersih.
4. **Tidak ada refund otomatis.** Refund diputuskan dan dijalankan manual oleh pengurus.
5. **Bukti bayar disimpan di R2** dan ikut aturan retensi; tidak perlu lagi menyimpan screenshot
   pembayaran di galeri ponsel siswa sebagai satu-satunya bukti.
6. **Kalau server mati, pembayaran tetap bisa diterima** (QRIS statis koperasi tetap valid), tetapi
   pencatatan pesanan harus ditunda sampai sistem hidup.

## 7. Perubahan yang Terasa bagi Developer

- Satu bahasa untuk frontend dan backend: TypeScript.
- Tipe & skema validasi dipakai bersama lewat `packages/shared` (tidak ada duplikasi aturan).
- `packages/qris` adalah modul murni dengan test; bisa dipakai di CLI atau tool lain.
- Worker lebih kecil dan lebih sederhana: satu state machine, tanpa state gateway.
- Test backend berbasis unit test murni (tanpa miniflare), jadi cepat dan stabil di lokal
  (repo ini tidak memakai CI otomatis; gate dijalankan manual sebelum push/deploy).
- File maksimal ~300 baris; tidak ada lagi `public-order-finalization.ts` 1.200 baris.

## 8. Risiko Migrasi & Mitigasi

| Risiko                                         | Mitigasi                                                                           |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| Admin lupa memverifikasi → pesanan kedaluwarsa | notifikasi Telegram + antrean diurutkan dari yang terlama + masa verifikasi 24 jam |
| Nominal unik bertabrakan                       | index unik parsial + retry maksimal 10×                                            |
| Bukti palsu / dipakai ulang                    | hash SHA-256 + sinyal Telegram Security + keputusan admin                          |
| Approve ganda memotong stok dua kali           | compare-and-set + statement yang dijaga status reservasi                           |
| Bukti bayar bocor ke publik                    | prefix `proofs/` hanya lewat route ber-otorisasi                                   |
| Data v1 hilang                                 | database v1 lama disimpan terpisah; impor manual bila perlu                        |
| Operator bingung alur baru                     | `WORKFLOW.md` §1 & §5 + label status yang eksplisit di UI                          |

## 9. Checklist Go-Live

- [ ] string QRIS statis koperasi diuji di aplikasi bank/e-wallet (nominal masuk dengan benar)
- [ ] akun admin production dibuat, password kuat, `JWT_SECRET` dirotasi
- [ ] bucket R2 dibuat (privat) + binding `BUCKET` benar
- [ ] schema production dijalankan, cron terpasang (`*/10 * * * *`)
- [ ] notifikasi Telegram diuji ke 3 topic
- [ ] alur end-to-end dicoba: checkout → bayar → bukti → approve → ambil → verifikasi publik
- [ ] secret v1 (`PAKASIR_*`) dihapus dari Cloudflare setelah kode v2 aktif
