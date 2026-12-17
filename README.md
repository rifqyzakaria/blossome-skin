# Blossomé Clinic Management System (BC-CMS v2.0)

Sistem manajemen klinik estetika medis berbasis **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Zod**, dan **Self-Hosted Supabase (PostgreSQL + RLS + Realtime + RPC)**.

## Fitur Utama
- **Single Source of Truth**: Skema validasi Zod (`src/lib/schemas/*.ts`) dan tipe TypeScript (`src/types/database.ts`) bebas `any`, serta kalkulasi keuangan integer presisi (`src/lib/utils/currency.ts`).
- **Role-Based Access Control (RBAC)**:
  - `superuser` (*hidden* dari seluruh daftar/query pengguna lain), akses penuh, matriks RBAC, reset password lintas akun, master komponen biaya opsional, dan audit trail.
  - `admin`: Master Data, jadwal praktik dokter, melihat **slot kosong** untuk booking, transaksi/pembayaran multi-metode (`Tunai`, `Transfer`, `QRIS`), dan arus kas.
  - `doctor`: Melihat daftar pasien yang **sudah booking** pada jadwalnya, update status antrean, input order treatment/produk & pemakaian BHP.
  - `patient`: Edit profil & password sendiri, melihat **slot kosong** dokter untuk booking, melihat riwayat treatment & cetak invoice pribadi.
- **Transaksi Atomik & Audit Trail**:
  - `create_booking_atomic` mencegah *double booking* secara atomik.
  - `finalize_transaction_atomic` menyimpan transaksi, memotong stok produk & BHP, mencatat `cashflow_ledger` (`inflow` & `outflow_bhp`), dan mencetak invoice `INV/BC/YYYYMMDD/XXXX` (format **A4** & **Thermal 80mm**) berzona waktu **WIB**.
- **PWA**: `manifest.webmanifest` & Service Worker (`public/sw.js`) dengan kebijakan *Cache-First* untuk aset statis dan *Network-Only* untuk endpoint API/Supabase.

## Menjalankan Secara Lokal (Demo Mode)
Aplikasi otomatis berjalan dalam **Local Demo Mode** (persisten di `localStorage` + sinkronisasi tab `BroadcastChannel`) apabila `NEXT_PUBLIC_SUPABASE_URL` belum diisi:

```bash
npm install
npm run dev
```

### Akun Demo
- **Admin Management**: `admin@blossome.clinic` / `BlossomeUser2026!`
- **Dokter**: `clarissa@blossome.clinic` / `BlossomeUser2026!`
- **Pasien**: `sabrina@blossome.clinic` / `BlossomeUser2026!`
- **Superuser (Tersembunyi)**: `superuser@blossome.clinic` / `BlossomeSuper2026!`

## Menghubungkan ke Self-Hosted Supabase (Proxmox Dual-LXC)
1. Jalankan skrip SQL di `supabase/migrations/` secara berurutan (`001_schema.sql` sampai `005_seed.sql`) pada **CT-Supabase**.
2. Salin `.env.example` menjadi `.env.local` dan isi `NEXT_PUBLIC_SUPABASE_URL` serta `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Gunakan `deploy/nginx.conf` pada **CT-App** di belakang **Cloudflare Tunnel**, serta jadwalkan `deploy/backup-postgres.sh` di **CT-Supabase** via cron harian.
