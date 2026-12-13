# Workflow Sistem Koperasi TWOSRA

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: sumber kebenaran alur bisnis, aturan data, dan failure mode runtime

Dokumen ini menjelaskan **apa yang sistem lakukan dan mengapa**, bukan cara deploy (lihat
[`DEPLOY.md`](DEPLOY.md)) atau bentuk endpoint (lihat [`docs/API.md`](docs/API.md)).

## 1. Versi Sederhana

Jika dijelaskan ke orang non-teknis:

1. siswa memilih barang di katalog
2. sistem menahan stok sebentar supaya tidak bentrok dengan pembeli lain
3. sistem membuat QRIS dengan nominal **tepat** (termasuk kode unik kecil)
4. siswa membayar dari aplikasi apa pun, lalu memfoto bukti bayar dan mengunggahnya
5. admin memeriksa bukti itu dan menekan "setujui" atau "tolak"
6. barang diambil di koperasi, admin menandai "sudah diambil"

Kalimat kuncinya:

> browser boleh mengirim data, tetapi **server dan admin** yang memutuskan hasil akhirnya.

## 2. Aktor

| Aktor  | Bisa                                                                                                  | Tidak bisa                                                             |
| ------ | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Siswa  | lihat katalog, checkout, bayar, unggah bukti, lacak pesanan, unduh struk                              | melihat pesanan orang lain, mengubah stok/harga, menandai lunas        |
| Admin  | verifikasi bukti, setujui/tolak, tandai pengambilan, kelola produk, atur QRIS & toko, lihat statistik | membatalkan pesanan yang sudah lunas, mengembalikan status pengambilan |
| Publik | verifikasi keabsahan struk lewat `verification_token`                                                 | melihat nomor WA, detail pembayaran, atau pesanan lain                 |

## 3. Prinsip Inti

1. **Server adalah sumber kebenaran.** Harga, subtotal, kode unik, total, dan status hanya dihitung backend.
   Payload browser yang berbeda tidak pernah dipakai untuk data final.
2. **Stok publik = stok fisik − reservasi aktif.** `products.stock` adalah stok fisik.
3. **Pesanan lahir saat checkout**, bukan setelah pembayaran. Inilah yang membuat bukti bayar bisa
   ditempelkan ke pesanan dan antrean verifikasi admin punya objek yang jelas.
4. **Nominal pembayaran harus unik antar pesanan aktif.** Kode unik acak Rp1–Rp99 ditambahkan ke
   subtotal; index unik parsial di database menjadi jaminan terakhir.
5. **Bukti bayar bukan aset publik.** Hanya siswa pemilik token dan admin yang bisa melihatnya.
6. **Verifikasi manual adalah keputusan manusia yang tercatat.** Setiap approve/reject masuk
   `payment_reviews` (siapa, kapan, nominal yang dicek, catatan).
7. **Menutup toko hanya menghentikan pesanan baru.** Pesanan yang sudah ada tetap boleh dibayar,
   diverifikasi, dan diambil.
8. **Status pengambilan satu arah**: `BELUM_DIAMBIL → SUDAH_DIAMBIL`, hanya dari admin.
9. **Sesi admin tunggal**: login baru menendang sesi lama.

## 4. Alur Siswa

### 4.1 Katalog

- `GET /api/products` mengembalikan **stok tersedia**, bukan stok mentah.
- Pesanan yang menunggu pembayaran atau verifikasi ikut menahan stok.
- Respons katalog boleh di-cache publik singkat (`max-age=15`); harga & stok tetap dihitung ulang
  server saat checkout, jadi cache tidak bisa menyebabkan oversell.

### 4.2 Keranjang

- Keranjang hidup di `localStorage` (`koperasi_cart_v2`).
- Maksimal **5 jenis barang** dan **20 unit per barang**.
- Keranjang tidak pernah dipercaya server: server selalu menghitung ulang dari kode produk + jumlah.

### 4.3 Checkout

`POST /api/orders` dengan identitas + item. Backend:

1. menolak bila toko sedang ditutup (`STORE_CLOSED`);
2. memvalidasi nama, kelas, nomor WA, tanggal & slot pengambilan;
3. mengambil harga dari database dan menghitung subtotal;
4. menolak subtotal < Rp1.000;
5. mengalokasikan kode unik 1–99 yang belum dipakai pesanan aktif lain;
6. membuat QRIS dinamis dari string QRIS statis koperasi;
7. menyimpan pesanan + item + reservasi stok;
8. mengirim notifikasi Telegram (opsional, non-blocking).

Yang diterima siswa: `order.id`, `lookup_token`, rincian nominal, QRIS, dan `expires_at`.

Aturan jadwal pengambilan:

- tanggal: hari ini (WIB) sampai **7 hari** ke depan;
- slot: `ISTIRAHAT_1`, `ISTIRAHAT_2`, atau `SEPULANG_SEKOLAH` (lihat `packages/shared/src/domain.ts`).
- jam operasional yang tampil di UI (`open_time`/`close_time` di `app_settings`, default
  `07:00`/`15:30`) hanyalah teks informasi; **bukan** pembatas checkout dan tidak membatasi slot.

### 4.4 Pembayaran

- Siswa memindai QRIS dinamis. Nominal sudah terisi; **tidak perlu mengetik apa pun**.
- Nominal = `subtotal + kode unik`. Kode unik ditampilkan terpisah agar siswa paham mengapa
  totalnya "aneh" dan tidak membulatkannya sendiri.
- Masa berlaku awal: **120 menit** sejak pesanan dibuat.

### 4.5 Unggah Bukti

`POST /api/orders/:token/proof` (multipart, field `proof`):

- format `jpeg/png/webp`, maksimal **3 MB**, diverifikasi dengan MIME **dan** magic bytes;
- unggahan **wajib** `multipart/form-data` (field `proof`); bila `Content-Length` melebihi
  `3 MB + margin multipart 512 KB`, ditolak `413` sebelum body diparse;
- maksimal **5 kali unggahan** per pesanan (termasuk unggah ulang setelah ditolak);
- status yang boleh mengunggah hanya `MENUNGGU_PEMBAYARAN` dan `DITOLAK`; pada
  `MENUNGGU_VERIFIKASI` bukti **tidak** bisa diganti (server menolak `409 INVALID_ORDER_STATUS`),
  siswa menunggu keputusan admin;
- hash SHA-256 disimpan; bila hash sama dengan pesanan lain, dicatat sebagai sinyal keamanan
  (tidak otomatis ditolak, karena screenshot sah bisa mirip);
- status berubah `MENUNGGU_PEMBAYARAN`/`DITOLAK` → `MENUNGGU_VERIFIKASI`; bila sudah lewat
  `expires_at`, pesanan menjadi `KEDALUWARSA` + stok dilepas dan respons `409 ORDER_EXPIRED`;
- **masa berlaku diperpanjang otomatis menjadi 24 jam** dan reservasi stok ikut diperpanjang,
  supaya stok tidak lepas hanya karena admin belum sempat mengecek.

### 4.6 Setelah Verifikasi

| Hasil         | Yang dilihat siswa                                                           |
| ------------- | ---------------------------------------------------------------------------- |
| `DIBAYAR`     | struk sukses, jadwal pengambilan, tombol unduh PDF, tautan verifikasi publik |
| `DITOLAK`     | alasan penolakan + form unggah ulang                                         |
| `KEDALUWARSA` | penjelasan + CTA memesan ulang (stok sudah dilepas)                          |

## 5. Alur Admin

1. **Login** dengan cookie HttpOnly; sesi berlaku 1 jam; login baru menendang sesi lama.
2. **Antrean verifikasi**: server mengurutkan daftar `MENUNGGU_VERIFIKASI` dari yang
   paling lama menunggu (`ORDER BY created_at ASC`); status lain tetap terbaru dulu.
3. **Periksa bukti**: lihat foto, cocokkan nominal yang masuk dengan `total_amount`.
   - Nominal sama → **Setujui** (`DIBAYAR`): stok fisik dipotong, reservasi menjadi `CONSUMED`.
   - Nominal beda → sistem menolak menyimpan kecuali admin sengaja menandai _override mismatch_;
     selisih tetap tercatat di catatan review.
   - Bukti tidak valid → **Tolak** dengan alasan; siswa boleh unggah ulang.
4. **Pengambilan**: setelah barang benar-benar diserahkan, tandai `SUDAH_DIAMBIL`.
5. **Produk**: CRUD. Perubahan kode/nama/kategori/harga dan penghapusan **ditolak** bila produk
   sedang punya reservasi aktif. Stok fisik tidak boleh diturunkan di bawah jumlah reservasi.
6. **Pengaturan**: buka/tutup toko + catatan, string QRIS (divalidasi & dipratinjau), foto QRIS
   opsional, nomor WA admin, ganti password.
7. **Statistik**: hanya menghitung pesanan `DIBAYAR`. Tidak ada fee gateway, sehingga pendapatan
   kotor = pendapatan bersih = Σ `total_amount`.

## 6. Kode Unik & Anti-Tabrakan Nominal

Tujuan: dua siswa yang memesan nominal sama tidak tertukar pembayarannya saat admin mencocokkan
mutasi rekening/QRIS.

1. `subtotal` dihitung server.
2. Pilih `unique_code` acak 1–99 sehingga `subtotal + unique_code` **belum dipakai** pesanan aktif lain.
3. `CREATE UNIQUE INDEX ... ON orders(total_amount) WHERE status IN ('MENUNGGU_PEMBAYARAN','MENUNGGU_VERIFIKASI')`
   memastikan tidak ada dua pesanan berstatus `MENUNGGU_*` dengan total sama, bahkan saat dua orang
   checkout bersamaan; status `DITOLAK` dijaga query aplikasi (lihat poin 5).
4. Jika insert bentrok, backend mengulang maksimal 10 kali dengan kode berbeda.
5. Nominal `DITOLAK` **tetap dihitung** sebagai pesanan aktif saat alokasi kode unik sampai
   `expires_at` (stok juga masih ditahan). Jaminannya berlapis: query aplikasi menghitung
   `MENUNGGU_PEMBAYARAN` + `MENUNGGU_VERIFIKASI` + `DITOLAK`, sedangkan partial unique index
   hanya berlaku untuk dua status pertama. Perluasan index ke `DITOLAK` **diputuskan tidak dibuat**
   (tanpa migration `0003`); jaminannya dikunci test `orders-query.test.ts`. Nominal benar-benar bebas
   setelah `DIBAYAR`/`KEDALUWARSA`/`DIBATALKAN`, atau setelah `DITOLAK` berubah menjadi `KEDALUWARSA`.

## 7. Model Reservasi Stok

`stock_reservations.status`:

- `RESERVED` — menahan stok selama pesanan aktif
- `RELEASED` — dilepas (batal, kedaluwarsa)
- `CONSUMED` — dikonsumsi saat admin menyetujui pembayaran

Reservasi dibuat **dalam alur yang sama** dengan pembuatan pesanan. Guard SQL memastikan
`stok tersedia ≥ quantity` pada saat insert, sehingga dua checkout bersamaan tidak bisa menjual
unit yang sama (SQLite/D1 menulis secara serial).

Reservasi dilepas bila: siswa membatalkan, lewat `expires_at`, atau cron menemukan reservasi
kedaluwarsa. Reservasi dikonsumsi saat approve.

Perpanjangan reservasi setelah bukti diunggah dijalankan dalam **satu batch** dengan update
`orders.expires_at`, sehingga stok tidak bisa lepas di antara dua tulisan.

## 8. State Machine Pesanan

| Dari                                                      | Aksi               | Ke                          | Efek                                             |
| --------------------------------------------------------- | ------------------ | --------------------------- | ------------------------------------------------ |
| —                                                         | checkout           | `MENUNGGU_PEMBAYARAN`       | buat reservasi, QRIS dinamis, `expires_at +120m` |
| `MENUNGGU_PEMBAYARAN`                                     | unggah bukti       | `MENUNGGU_VERIFIKASI`       | `expires_at +24j`, reservasi diperpanjang        |
| `DITOLAK`                                                 | unggah ulang       | `MENUNGGU_VERIFIKASI`       | `expires_at +24j`                                |
| `MENUNGGU_PEMBAYARAN`                                     | batal              | `DIBATALKAN`                | reservasi `RELEASED`                             |
| `MENUNGGU_VERIFIKASI`                                     | admin setujui      | `DIBAYAR`                   | stok dipotong, reservasi `CONSUMED`, `paid_at`   |
| `MENUNGGU_VERIFIKASI`                                     | admin tolak        | `DITOLAK`                   | reservasi tetap `RESERVED`, alasan dicatat       |
| `MENUNGGU_PEMBAYARAN` / `MENUNGGU_VERIFIKASI` / `DITOLAK` | lewat `expires_at` | `KEDALUWARSA`               | reservasi `RELEASED`                             |
| `DIBAYAR`                                                 | admin tandai ambil | `DIBAYAR` + `SUDAH_DIAMBIL` | `picked_up_at`                                   |

Semua transisi admin memakai **compare-and-set** (`WHERE status = ...`). Aksi ganda (double click,
dua tab admin) tidak menghasilkan efek dua kali; request kedua mendapat `409`.

## 9. Kedaluwarsa & Pembersihan

| Pekerjaan            | Kapan                         | Efek                                                                                                         |
| -------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Lazy sweep reservasi | sebelum operasi stok/checkout | lepas reservasi `RESERVED` yang lewat `expires_at`                                                           |
| Cron `*/10 * * * *`  | tiap 10 menit                 | pesanan aktif kedaluwarsa → `KEDALUWARSA` + release; hapus rate limit kedaluwarsa; purge audit log > 90 hari |

Catatan: pesanan `DIBAYAR` **tidak pernah** kedaluwarsa. Yang kedaluwarsa hanya yang belum selesai.

## 10. Failure Mode yang Perlu Diketahui

| Situasi                                                                     | Perilaku sistem                                            | Tindakan operator                            |
| --------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------- |
| Dua siswa checkout unit terakhir bersamaan                                  | satu berhasil, satu dapat `STOCK_INSUFFICIENT`             | siswa menyesuaikan keranjang                 |
| Nominal unik habis untuk subtotal tertentu (>99 pesanan aktif nominal sama) | checkout ditolak, siswa diminta coba lagi                  | jarang; pantau antrean verifikasi            |
| Bukti diunggah tapi admin tidak pernah mengecek                             | pesanan `KEDALUWARSA` setelah 24 jam, stok dilepas         | verifikasi rutin; Telegram membantu          |
| Admin approve dua kali                                                      | request kedua `409`, tidak ada pemotongan stok ganda       | aman                                         |
| Bukti sama dipakai dua pesanan                                              | diterima + sinyal ke Telegram Security                     | periksa manual, minta bukti baru bila curiga |
| Siswa salah transfer nominal                                                | admin tolak dengan alasan; siswa bayar ulang               | refund manual di luar sistem bila perlu      |
| Notifikasi Telegram mati                                                    | transaksi tetap jalan, error hanya di-log                  | tidak perlu tindakan                         |
| Toko ditutup saat siswa sedang checkout                                     | checkout baru ditolak, pesanan yang sudah ada tetap lanjut | informasikan lewat catatan toko              |

## 11. Keamanan & Anti-Tampering

- Harga dan total selalu dihitung ulang dari database. Field asing dari browser (mis. `total`)
  ditolak `422 VALIDATION_ERROR` karena `createOrderSchema` bersifat **strict**.
- Bukti bayar hanya bisa diakses lewat token pesanan atau sesi admin; prefix R2 `proofs/` tidak publik.
- Semua request mutating melewati cek `Origin`/`Referer` (CSRF); **tidak ada bypass** header/secret,
  karena satu-satunya pemanggil mutating adalah browser UI sendiri.
- Rate limit dibedakan menurut risiko: endpoint tulis/administratif per IP (`order-create` 60/10
  menit, `proof-upload` 30/10 menit, login 8/15 menit, `admin-mutate` 240/10 menit), sedangkan
  endpoint baca per **IP + token** (`order-read`/`verify-read` 120/10 menit) supaya siswa di balik
  satu NAT/Wi-Fi sekolah tidak saling mengunci; `image-optimize` 60/10 menit per IP.
- Login gagal memakai pesan seragam agar tidak membocorkan username.
- Token (`lookup_token`, `verification_token`) dimask di log.
- Unggahan divalidasi MIME + magic bytes + batas ukuran.

## 12. Notifikasi Telegram (opsional)

| Event                                         | Topic    |
| --------------------------------------------- | -------- |
| Pesanan baru, bukti diunggah, approve/reject  | Order    |
| Bukti duplikat, login gagal (per percobaan)   | Security |
| Login sukses, ganti password, ubah pengaturan | Admin    |

Semua notifikasi bersifat _best effort_: dikirim lewat `waitUntil`, error ditelan dan hanya dicatat
di log.

## 13. Refund & Pembatalan

- Sistem **tidak** memiliki refund otomatis. Refund dilakukan manual oleh pengurus di luar sistem
  (mis. transfer balik), dan jejaknya dicatat manual di buku kas koperasi.
- Pembatalan oleh siswa hanya boleh sebelum ada bukti bayar.
- Pesanan yang sudah `DIBAYAR` tidak bisa dibatalkan maupun ditolak dari UI. Bila uang harus
  dikembalikan, itu keputusan pengurus di luar sistem; status pesanan tetap `DIBAYAR`.

## 14. Cara Membaca Dokumen Ini

- butuh penjelasan ke orang awam → §1
- butuh debug checkout/stok → §4.3, §4.5, §6, §7, §10
- butuh debug verifikasi pembayaran → §4.5, §5, §8, §10
- butuh paham keamanan → §11
- butuh tahu apa yang berubah dari v1 → [`MIGRATION.md`](MIGRATION.md)
