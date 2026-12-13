# Sistem Desain — Koperasi TWOSRA v2

## Metadata

- Last updated: 2026-12-13
- Owner: Tim Koperasi TWOSRA
- Scope: arah visual, token, komponen, dan aturan UI/UX

Dokumen ini menjelaskan **sistem** desain. Sumber kebenaran nilai adalah
`apps/web/src/styles/tokens.css`; dokumen ini menjelaskan maksud dan cara memakainya.
Pedoman kerja mengikuti skill [nuansa-ui-ux-design](https://github.com/zdansyah/nuansa-ui-ux-design-Skill-Agent).

## 1. Arah Desain

**Personality: terpercaya · ramah · rapi.**
Metafora: **buku kas koperasi modern** — kertas hangat, tinta gelap, hijau daun, dan detail
perforasi struk. Bukan aplikasi fintech yang dingin, bukan pula tampilan sekolah yang kaku.

| Aspek       | Keputusan                                                                        |
| ----------- | -------------------------------------------------------------------------------- |
| Kanvas      | kertas hangat `#fbfaf4`, kartu putih, garis tipis `#e4e3d8`                      |
| Warna utama | hijau daun `#2e6b3a` (bukan lime neon)                                           |
| Aksen       | lime hangat `#c6f26b`, dipakai **sparingly** (highlight, progress)               |
| Elevasi     | hampir tanpa bayangan; pemisah memakai border, bukan shadow                      |
| Bentuk      | control 10px · card 14px · sheet 20px · pill hanya untuk chip status             |
| Density     | seimbang di halaman siswa, compact di admin                                      |
| Signature   | garis perforasi + label mono uppercase untuk data transaksional                  |
| Mode        | terang sebagai default, token siap untuk gelap (`prefers-color-scheme` + toggle) |

Prinsip yang tidak boleh dilanggar:

1. **Satu aksi utama per area.** Tombol primer hanya satu; sisanya secondary/outline/ghost.
2. **Struktur di atas dekorasi.** Hierarki lewat ukuran, bobot, spasi, kontras — bukan border dan ikon di mana-mana.
3. **Sedikit teks.** Angka, chip, badge, progres menggantikan kalimat. Detail di balik "Lihat detail".
4. **Semua state dirancang**, bukan hanya happy path: loading, kosong, error, validasi, modal, 429, 401.
5. **Tanpa UI native browser.** Tidak ada `alert`/`confirm`/`prompt`, tidak ada tooltip kuning `title`.
6. **Tidak ada overflow horizontal** di 360px; tablet dan desktop punya tata letak sendiri, bukan versi diperkecil.

## 2. Token

Semua komponen **hanya** memakai token semantik. Jangan menulis warna/ukuran lepas di komponen.

### 2.1 Warna

| Token                       | Nilai (terang)              | Pemakaian                              |
| --------------------------- | --------------------------- | -------------------------------------- |
| `--color-primary`           | `#2e6b3a`                   | tombol primer, tautan, elemen aktif    |
| `--color-primary-hover`     | `#245630`                   | hover tombol primer                    |
| `--color-primary-soft`      | `#e8f2e4`                   | latar chip/label lembut                |
| `--color-primary-text`      | `#245630`                   | aksen sebagai teks (kontras ≥ 4.5:1)   |
| `--color-on-primary`        | `#ffffff`                   | teks di atas primary                   |
| `--color-highlight`         | `#c6f26b`                   | aksen lime, progres, penanda kode unik |
| `--color-bg`                | `#fbfaf4`                   | kanvas halaman                         |
| `--color-surface`           | `#ffffff`                   | kartu, panel, input                    |
| `--color-surface-muted`     | `#f2f1e9`                   | area sekunder, header tabel            |
| `--color-border`            | `#e4e3d8`                   | garis pemisah                          |
| `--color-text`              | `#15180f`                   | teks utama                             |
| `--color-text-muted`        | `#5d6355`                   | teks sekunder                          |
| `--color-success` / `-soft` | `#1b7a4b` / `#e7f4ec`       | `DIBAYAR`, sukses                      |
| `--color-warning` / `-soft` | `#8f5a00` / `#fbf0d6`       | `MENUNGGU_PEMBAYARAN`                  |
| `--color-danger` / `-soft`  | `#b3261e` / `#fbeae8`       | `DITOLAK`, error                       |
| `--color-info` / `-soft`    | `#2e6b9e` / `#e7f1f8`       | `MENUNGGU_VERIFIKASI`                  |
| `--chart-1..4`              | hijau, kuning, biru, zaitun | grafik (dipisah dari aksen UI)         |

Aturan: warna status **hanya** untuk status; jangan memakai merah/hijau dekoratif.
Kontras teks minimum 4.5:1; jangan menaruh teks di atas `--color-highlight` tanpa
`--color-highlight-text`.

### 2.2 Tipografi

| Peran                                | Font                              | Ukuran                     |
| ------------------------------------ | --------------------------------- | -------------------------- |
| Display/judul halaman                | **Bricolage Grotesque** (600/700) | `--text-2xl`..`--text-4xl` |
| UI/isi                               | **Plus Jakarta Sans**             | `--text-xs`..`--text-lg`   |
| ID pesanan, nominal struk, kode unik | **JetBrains Mono** (500)          | sesuai konteks             |

Font di-bundle lewat `@fontsource-variable/*` — **tidak ada CDN** (CSP ketat). Skala tipe
12/13/14/16/18/20/24/30/38 px. Jangan membuat ukuran baru di luar skala.

### 2.3 Spasi, radius, layout

- Spasi skala 4/8: `4, 8, 12, 16, 20, 24, 32, 40, 48, 64`.
- Radius: `--radius-control: 10px`, `--radius-card: 14px`, `--radius-sheet: 20px`, `--radius-sm: 6px`.
- Tinggi kontrol: 40px (default), 32px (small), 48px (large).
- Lebar halaman: 1200px; form 640px; teks bacaan 680px; gutter 16px.
- Jarak antar-blok 24px, antar-kontrol 12px, padding kartu 16px (ponsel) / 24px (desktop).
- Satu elemen menyerap sisa tinggi layar; bottom stack (CTA) memakai ritme 12px.

## 3. Komponen

Satu implementasi per komponen di `apps/web/src/components/ui/`. Dilarang menulis ulang gaya
tombol/input/kartu di file halaman.

| Komponen                      | Varian / state wajib                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| `Button`                      | primary, secondary, outline, ghost, danger; sm/md/lg; hover, focus-visible, active, disabled, loading  |
| `IconButton`                  | `aria-label` wajib; ukuran 32/40; tooltip teks                                                         |
| `Input`, `Textarea`, `Select` | label, hint, error inline, disabled, readonly; tanpa `title`                                           |
| `Field`                       | label + hint + error + `aria-describedby`                                                              |
| `Card`                        | outlined; header/body/footer; tanpa shadow                                                             |
| `Badge`, `StatusBadge`        | memetakan `ORDER_STATUS_META` / `PICKUP_STATUS_META` ke tone semantik                                  |
| `Modal`, `ConfirmDialog`      | focus trap, ESC, scroll lock, `role="dialog"` + `aria-modal`                                           |
| `Table`                       | desktop tabel, mobile kartu; empty; loading skeleton (sortir tabel belum ada; sortir hanya di katalog) |
| `EmptyState`                  | ikon, judul singkat, satu aksi                                                                         |
| `Skeleton`, `Spinner`         | tanpa layout shift                                                                                     |
| `PageHeader`                  | judul, deskripsi 1 baris, aksi utama                                                                   |
| `Tabs`                        | keyboard arrow, `aria-selected`                                                                        |
| `Pagination`                  | prev/next + nomor, disabled state                                                                      |
| `Money`                       | format `Rp` konsisten + varian mono untuk struk                                                        |
| `CopyButton`                  | umpan balik "Tersalin" lewat toast                                                                     |
| `FileDropzone`                | drag & drop, klik, validasi tipe/ukuran, preview, progress, error                                      |

Feedback: satu sistem **toast + modal + inline error**. Tidak ada dialog native.

## 4. Pola Halaman

### 4.1 Siswa (mobile-first)

- Header ringkas: logo + nama koperasi, pencarian, tombol keranjang dengan badge.
- Katalog: hero maksimal 2 baris + 1 CTA, chip kategori, grid 2/3/4 kolom.
- Keranjang: sheet dari bawah (ponsel) / panel samping (desktop), qty stepper, subtotal.
- Checkout: form satu kolom, ringkasan sticky di desktop, tombol submit penuh di ponsel.
- Status pesanan: kartu QR dominan, rincian nominal mono, langkah bernomor (maks. 4), area unggah jelas.
- Struk/PDF: gaya buku kas — garis perforasi, label mono uppercase, total tebal.

### 4.2 Admin

- Desktop: sidebar kiri (navigasi 5 item) + topbar (judul, akun, aksi).
- Tablet: rail ikon.
- Mobile: drawer + tabel berubah menjadi kartu; aksi utama tetap satu per layar.
- Antrean verifikasi adalah layar terpenting: bukti besar, nominal tagihan vs nominal diterima,
  dua aksi jelas (Setujui / Tolak).
- Statistik: KPI dulu, lalu tren, lalu produk terlaris. Grafik memakai `--chart-*`.

## 5. Aksesibilitas

- Semua input punya `<label>`; ikon-tombol punya `aria-label`.
- `:focus-visible` ring memakai `--ring`, minimal 3px.
- Status dinamis diumumkan lewat `aria-live="polite"`.
- Target sentuh ≥ 44×44px di ponsel: `Button`, `IconButton`, `Tabs`, `Pagination`, dan stepper
  keranjang memakai 44px di viewport kecil dan tetap rapat (36–40px) di `sm`/desktop.
- Modal: fokus masuk ke elemen pertama, `Esc` menutup, fokus kembali ke pemicu.
- Tidak ada informasi yang disampaikan hanya lewat warna.
- Hormati `prefers-reduced-motion` (`--duration: 0ms`).
- Gambar punya `alt`; gambar dekoratif `alt=""`.

## 6. Performa

- Rute admin di-lazy-load; bundel dipisah per area.
- Katalog `/api/products` boleh di-cache publik singkat (15 detik); endpoint berisi data pesanan
  tetap `no-store`.
- Gambar `loading="lazy"` + dimensi eksplisit untuk mencegah layout shift.
- Font `woff2` variabel di-bundle lewat `@fontsource-variable` dengan `font-display: swap`;
  tidak ada request font eksternal. (Preload `<link>` belum dipasang.)
- Animasi hanya `transform`/`opacity`.
- Halaman siswa pertama harus bisa dipakai di koneksi sekolah yang lambat (< 3 detik di 3G).

## 7. Melakukan Re-theme

Untuk mengganti identitas visual tanpa menyentuh komponen:

1. Ubah nilai di `apps/web/src/styles/tokens.css` (blok `:root` dan `[data-theme='dark']`).
2. Sesuaikan `--chart-*` agar cocok dengan palet baru.
3. Ganti font di `@theme`/`--font-*` dan impor `@fontsource-variable` yang sesuai.
4. Jangan mengubah ukuran/komponen kecuali memang ingin mengubah density.

## 8. Yang Tidak Boleh Dilakukan saat Merapikan UI

- menghapus field form, kolom tabel, filter, aksi, atau menu tanpa persetujuan pemilik produk;
- mengganti `id`/`name`/`data-*` yang dipakai test atau handler;
- menambahkan dependency UI baru (mis. shadcn/MUI) — sistem ini sengaja memakai komponen sendiri;
- menambah CDN font/ikon/script (CSP memblokir, dan memperlambat);
- membuat warna/ukuran di luar token.
