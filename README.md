# GEARO

Sistem bengkel motor.

- Tahap 1: nota servis (cek, setuju, kerja, bayar), daftar servis, stok dan harga jasa, belanja dan supplier, pelanggan, struk 80 mm.
- Akun pemilik: pemilik bisa punya username (masuk pakai email atau username), pemilik bisa mengubah username semua akun, ganti email pemilik lewat tautan konfirmasi atau langsung setelah password dicek bila email tidak bisa dikirim.
- Akun dan PWA: akun pegawai dibuat pemilik dengan username (tanpa email), pendaftaran sendiri ditutup setelah ada pemilik, lupa password lewat email untuk pemilik, aplikasi bisa dipasang (manifest, ikon dari logo, service worker, halaman offline).
- Revisi 2b: data barang lengkap (foto, kode, merek, satuan, cocok untuk, lokasi rak, kategori yang bisa ditambah sendiri), halaman detail barang, PPN per nota, struk baru dengan logo, logo bengkel di semua tempat termasuk favicon, pengaturan bengkel per bagian, tutup kasir dengan rincian laci, slip gaji per pegawai dengan terbilang, data pegawai (jabatan, tunjangan), reset password oleh pemilik, sub menu Pengguna dan akses, nota servis baru untuk kasir dengan KM opsional, ringkasan margin di Biaya dan modal.
- Tahap 2: piutang (bayar nanti dan cicilan), biaya dan modal, gaji dan komisi (kasbon, bayar gaji), laporan laba, tutup kasir harian, pengingat servis lewat WA, saran belanja otomatis, mode HP mekanik (/kerja), pembayaran (QRIS dan kertas QR A5), hak akses per peran dengan PIN pemilik, catatan aktivitas.

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4
- Supabase (Auth, Postgres dengan RLS, Realtime), proyek `gearo` (ref `dedxrihatmsykfqgwuvt`, Singapura)
- Animasi: three.js (partikel berubah bentuk), motion

## Jalankan lokal

```bash
cp .env.example .env.local   # isi URL dan publishable key Supabase
npm install
npm run dev
```

## Database

Skema, RLS, trigger, dan fungsi RPC ada di migrasi proyek Supabase (Dashboard, Database, Migrations):

1. `core_schema`: tabel, enum, RLS, trigger penjaga status nota, RPC `approve_work_order`, `pay_work_order`, `cancel_work_order`, `create_purchase`, `adjust_stock`
2. `price_list_and_sample_data`: daftar harga jasa awal, `load_sample_data()`, `reset_all_data()`
3. `realtime_work_orders`: realtime untuk nota dan item nota
4. `lock_internal_functions`: fungsi trigger dan penomoran tidak bisa dipanggil lewat API
8. `username_pemilik_email`: set_username, login_email, change_my_email, sinkron email profil
7. `akun_username_pwa`: username pegawai, admin_create_account, tutup pendaftaran sendiri, ikon aplikasi
6. `revisi_2b_main`, `revisi_2b_sample_reset`: lokasi rak, kategori, PPN, logo, pegawai, slip gaji, password sementara, rincian laci, belanja dari laci
5. `wo_status_piutang`, `tahap2_core`, `tahap2_sample_data_and_grants`, `purchases_spend_guard`, `harden_helpers`: pembayaran dan piutang, biaya, modal, gaji, kasbon, pengingat, tutup kasir, izin per peran dan PIN pemilik, catatan aktivitas, penyimpanan gambar QRIS

Untuk menarik skema ke folder ini:

```bash
npx supabase link --project-ref dedxrihatmsykfqgwuvt
npx supabase db pull
```

## Aturan alur nota

- Mekanik mengecek motor, mengisi hasil cek, jasa dan suku cadang, lalu mengirim ke kasir.
- Kasir menjelaskan ke pelanggan (di bengkel atau lewat WA) dan mencatat persetujuan. Stok berkurang saat disetujui.
- Setelah disetujui, mekanik hanya bisa mencentang pekerjaan yang selesai.
- Pembayaran hanya lewat kasir. Perubahan status langsung diblokir oleh trigger di database.

## Peran

Akun pertama yang dibuat di `/setup` menjadi pemilik. Akun berikutnya (dari `/daftar`) menunggu pemilik memberi peran di menu Pengguna dan mekanik.
