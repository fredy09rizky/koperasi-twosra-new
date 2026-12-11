# Current State

## Metadata

- Last updated: 2026-12-12
- Owner: Tim Koperasi TWOSRA
- Scope: status aktif proyek, area sensitif, dan risiko terkini

Kode terbaru tetap menjadi sumber kebenaran utama. Dokumen ini hanya ringkasan orientasi.

## 1. Status

| Area                                                               | Status                         |
| ------------------------------------------------------------------ | ------------------------------ |
| Backend API (manual payment, upload bukti, admin verifikasi)       | aktif                          |
| Modul QRIS dinamis                                                 | aktif, dengan unit test        |
| Frontend siswa (katalog, checkout, status pesanan, lacak)          | aktif                          |
| Frontend admin (dashboard, pesanan, produk, statistik, pengaturan) | aktif                          |
| Halaman verifikasi publik                                          | aktif                          |
| Notifikasi Telegram                                                | opsional, aktif bila env diisi |
| Payment gateway                                                    | **dihapus permanen**           |

## 2. Keputusan Stabil

- pesanan dibuat saat checkout (`MENUNGGU_PEMBAYARAN`), bukan setelah dibayar
- total = `subtotal + unique_code` (kode acak 1–99), tanpa fee
- index unik parsial menjaga total antar pesanan aktif tidak kembar
- QRIS dinamis dibuat server dari string QRIS statis di `app_settings.qris_payload`
- bukti bayar di R2 prefix `proofs/`, hanya via route ber-otorisasi
- unggah bukti memperpanjang masa berlaku menjadi +24 jam
- approve = CAS + potong stok + reservasi `CONSUMED` + `payment_reviews`, dalam satu batch
- reject = `DITOLAK`, reservasi tetap ditahan, siswa boleh unggah ulang (maks. 5×)
- kedaluwarsa via cron 10 menit + lazy sweep; `DIBAYAR` tidak pernah kedaluwarsa
- statistik hanya menghitung `DIBAYAR`
- admin single session, PBKDF2-SHA256 100.000 iterasi, JWT cookie HttpOnly 1 jam
- rate limit berbasis D1 (tanpa Durable Object)
- CSRF Origin/Referer check untuk semua request mutating
- unggahan divalidasi MIME + magic bytes

## 3. Area Sensitif

1. `apps/api/src/services/order-create.ts` — reservasi stok & alokasi kode unik.
2. `apps/api/src/services/admin-orders.ts` — approve/reject, CAS, batch stok.
3. `apps/api/src/services/proof.ts` — unggahan, magic bytes, R2, transisi status.
4. `apps/api/src/middleware/auth.ts` + `services/auth.ts` — sesi tunggal admin.
5. `apps/api/src/lib/rate-limit.ts` — fixed window lintas isolate.
6. `packages/qris/src/convert.ts` — perhitungan CRC & penyisipan nominal.
7. `apps/web/src/lib/auth.tsx` + `lib/api.ts` — penanganan 401 dan `SESSION_REPLACED`.

## 4. Risiko / Follow-Up yang Diketahui

- **Belum ada test integrasi HTTP/D1 otomatis.** Alur end-to-end diverifikasi manual
  (`docs/TESTING.md`). Menambah `@cloudflare/vitest-pool-workers` memerlukan penurunan Vitest ke 4.x.
- **Belum ada verifikasi visual otomatis** (screenshot regression). Gate desain masih manual.
- **Retensi bukti bayar** belum diotomatiskan; atur R2 lifecycle bila volume foto meningkat.
- **Refund manual** tidak tercatat di sistem; hanya kebijakan luring.
- **Nomor WA admin** disimpan di `app_settings` dan ditampilkan publik — pastikan memang nomor
  yang boleh dihubungi siswa.
- **Dark mode** bergantung pada kesiapan token di `apps/web/src/styles/tokens.css`; jika belum
  lengkap, aktifkan hanya setelah seluruh halaman diuji.
- **D1 free tier**: pantau baris dibaca/hari bila trafik naik (indeks sudah dipasang untuk query utama).

## 5. Perintah Verifikasi

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm build
```

## 6. Baca Selanjutnya

- `docs/ai/START_HERE.md`
- `docs/ai/DECISIONS.md`
- `WORKFLOW.md`
- `docs/API.md`
- `docs/TESTING.md`
