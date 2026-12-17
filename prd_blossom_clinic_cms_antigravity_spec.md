# PRODUCT REQUIREMENTS DOCUMENT (PRD)

**Project Name:** Blossomé Clinic Management System (BC-CMS)

**Version:** 2.0 (Development Blueprint)

**Tech Stack:** TypeScript, Next.js (App Router) / React PWA, Tailwind CSS, Self-Hosted Supabase (PostgreSQL + Realtime + Auth + RLS)

**Infrastructure:** Proxmox VE (Dual LXC: CT App & CT Supabase), Cloudflare Tunnel, GitHub CI/Deploy

**Compliance & Quality:** ISO/IEC 27001, ISO/IEC 27005, Human-Crafted Modular Code & Organic Luxury UI

## 1. CORE ARCHITECTURE & ENGINEERING RULES (ANTI-REGRESSION)

Aturan wajib bagi seluruh proses *code generation* agar modul saling terhubung tanpa *error* berantai:

1. **Single Source of Truth (Types & Validation):**

   * Semua entitas bisnis wajib didefinisikan dalam skema **Zod** (`src/lib/schemas/*.ts`) dan diekspor sebagai tipe **TypeScript** (`src/types/database.ts`).

   * Dilarang menggunakan tipe `any` atau kalkulasi uang berbasis *floating-point* JS mentah tanpa pembulatan integer/desimal presisi (`NUMERIC(15,2)` di DB).

2. **Atomic Database Transactions (PostgreSQL RPC):**

   * Operasi lintas tabel **wajib** dieksekusi melalui fungsi RPC PostgreSQL (`supabase.rpc(...)`), meliputi:

     * `create_booking_atomic`: Validasi slot kosong + kunci jadwal + insert appointment + log histori.

     * `finalize_transaction_atomic`: Simpan transaksi + snapshot item + potong stok produk + catat & potong stok BHP + catat biaya tambahan + insert `cashflow_ledger` + log histori.

3. **Database-Level Audit Trail & RLS:**

   * Tabel `transactions`, `appointments`, dan `doctor_schedules` wajib memiliki PostgreSQL Trigger otomatis ke `audit_logs`.

   * Keamanan akses ditegakkan di layer **Row Level Security (RLS)** Supabase, bukan hanya disembunyikan di UI.

4. **UI/UX & Motion Standard (Non-Generic / Luxury Clinic):**

   * **Tipografi:** *Plus Jakarta Sans* (UI/Tabel/Form) + *Cormorant Garamond* (Heading utama & Header Invoice).

   * **Palet Warna:** *Warm Alabaster* (`#FAF8F5`) & *Deep Charcoal* (`#141517`) dengan aksen *Champagne Gold* / *Sage Emerald* (kustomisasi warna tema & dark/light mode disimpan per user).

   * **Simetri & Gerakan:** Grid kelipatan `4px/8px`, durasi transisi `200ms–260ms` kurva `cubic-bezier(0.22, 1, 0.36, 1)`.

   * **Konfirmasi Krusial:** Setiap aksi *submit* penting (simpan/batal transaksi, hapus master, booking/ubah jadwal, reset password, ubah RBAC) **wajib** melewati komponen `<ConfirmDialog />`.

## 2. USER ROLES & RBAC MATRIX

| Role Key | Label UI | Visibilitas & Hak Akses Inti | 
| ----- | ----- | ----- | 
| `superuser` | Superuser | **HIDDEN** dari seluruh daftar/dropdown/query bagi role lain. Akses penuh + *dev mode*, kelola RBAC, reset password semua akun, kelola komponen biaya opsional transaksi (mis. Transportasi). | 
| `admin` | Admin Management | Kelola Master Data (sesuai RBAC), kelola jadwal praktik dokter, lihat **slot kosong** dokter untuk booking, proses transaksi & pembayaran, monitoring arus kas. | 
| `doctor` | Dokter | Lihat pasien yang **sudah booking** pada jadwalnya + detail tindakan, input order treatment/produk & pemakaian BHP pasien, lihat dashboard pribadi. | 
| `patient` | User (Pasien) | Edit profil sendiri, reset password sendiri, lihat **slot kosong** dokter untuk booking, lihat riwayat treatment & unduh invoice pribadi. | 

> **Aturan Query Superuser:** Setiap query ke `users_profile` dari non-superuser wajib menerapkan filter `is_hidden = false` dan diproteksi oleh RLS policy.

## 3. DOMAIN DATA & MASTER MODULES

### 3.1. Master Data (CRUD & Detail)

1. **Biodata Dokter (`doctors_detail`):** Nama, gelar, No. STR/SIP, spesialisasi/kompetensi treatment, telepon, email, status aktif.

2. **Biodata Admin (`admins_detail`):** Nama, jabatan/shift, telepon, email, status aktif.

3. **Biodata Pasien (`patients_detail`):** No. Rekam Medis (`RM-YYYY-XXXX`), nama lengkap, tanggal lahir, jenis kelamin, telepon/WA, alamat, riwayat alergi, tipe kulit, catatan klinis.

4. **Daftar Treatment (`treatments`):** Kode, nama, durasi (menit), harga dasar (IDR), deskripsi, status aktif, serta **8 Kategori Wajib**:

   * `Facial`

   * `Microdermabrasi`

   * `Peeling`

   * `Microneedle`

   * `Injection` -> Sub-kategori wajib: `Keloid`, `Acne`, `Botox`, `PDRN DNA Salmon`, `PN DNA Salmon`, `Skin Booster`

   * `Celluma`

   * `Electro Cauter`

   * `Suntik / Infus Vitamin`

5. **Daftar Produk (`products` & `product_categories`):**

   * Mendukung CRUD kategori & detail produk (SKU, nama, satuan, harga jual, stok, stok minimum, catatan racikan, status aktif).

   * Kategori awal wajib: `Oral`, `Cream`, `Serum`, `Facewash`, `Toner`, `Product Racikan`.

6. **Master BHP / Bahan Habis Pakai (`bhp_items`):**

   * Kode, nama bahan, satuan (`pcs`, `gram`, `ml`, `lembar`), **nilai/biaya per satuan (IDR)**, stok gudang, status aktif.

   * *Contoh:* Kapas (satuan `pcs`, pemakaian `2`), Sabun Cuci Muka (satuan `gram`, pemakaian `5`).

## 4. MENU SPECIFICATIONS & WORKFLOWS

### Menu 1: Dashboard (Role-Based & Realtime)

* **Superuser & Admin:** KPI Pendapatan (Hari/Bulan), breakdown metode bayar (**Tunai**, **Transfer**, **QRIS**), total nilai beban BHP terpakai, jumlah appointment aktif, grafik tren arus kas & grafik treatment populer.

* **Dokter:** Ringkasan jumlah pasien hari ini, status antrean sesi (*Booked*, *In-Treatment*, *Completed*), dan jadwal praktik aktif.

* **Pasien:** Jadwal appointment aktif berikutnya, riwayat treatment terakhir, dan akses cepat invoice terakhir.

### Menu 2: Appointment Dokter (Realtime Sync)

* **Dokter:** Hanya menampilkan daftar pasien yang **sudah membooking** jadwalnya beserta detail klinis & treatment.

* **Admin & Pasien:** Hanya menampilkan **slot jadwal dokter yang kosong** untuk proses booking baru (data pasien lain yang sudah booking tidak terekspos).

* **Superuser:** Akses penuh seluruh jadwal, status, dan log perubahan.

* **Concurrency:** Unique constraint pada `(doctor_id, appointment_date, start_time)` untuk status aktif mencegah *double booking*.

### Menu 3: Transaksi, Pembayaran & Invoice

* **Input Order:** CRUD order treatment dan/atau produk untuk pasien (terhubung ke appointment atau *walk-in*).

* **Kalkulasi Otomatis Presisi:**

  * `Subtotal` = $\sum (\text{Harga Snapshot} \times \text{Qty})$

  * `Biaya Tambahan` = $\sum \text{Biaya Opsional}$ (daftar master biaya opsional seperti *Transportasi* hanya bisa ditambah/edit oleh **Superuser** di Pengaturan)

  * `Grand Total` = $\text{Subtotal} + \text{Biaya Tambahan} - \text{Diskon}$

* **Detail BHP Opsional:** Input item BHP yang terpakai selama tindakan $\rightarrow$ menghitung otomatis `Total Nilai BHP` berdasarkan harga satuan di Master BHP dan memotong stok BHP.

* **Metode Pembayaran:** Wajib mendukung:

  1. `Tunai` (input nominal bayar + hitung kembalian otomatis)

  2. `Transfer` (nama bank/rekening + nomor referensi)

  3. `QRIS` (nomor referensi/approval)

* **Arus Kas & Invoice:**

  * Status `Paid` otomatis mencatat entri ke `cashflow_ledger`.

  * Generate Invoice resmi **Blossomé Clinic** (`INV/BC/YYYYMMDD/XXXX`) lengkap dengan **tanggal dan jam transaksi (WIB)**, rincian item, metode bayar, dan fitur cetak (A4 / Thermal 80mm) / PDF.

### Menu 4: Pengaturan

* **Hak Akses & RBAC (Superuser Only):** Matriks izin `create/read/update/delete` per role & modul.

* **Manajemen Password:** Semua user dapat ganti/reset password sendiri; **Superuser** dapat reset/ubah password akun mana pun.

* **Urutan Menu & Sub-Menu:** Pengaturan urutan navigasi yang tersimpan konsisten.

* **Tema & Mode Layar:** Pengaturan palet warna aksen klinik dan *Light / Dark Mode*.

* **Master Komponen Biaya Opsional (Superuser Only):** CRUD biaya tambahan transaksi (seperti Transportasi).

## 5. DATABASE SCHEMA BLUEPRINT (SUPABASE POSTGRESQL)

```sql
-- 1. PROFILES & RBAC
CREATE TYPE user_role AS ENUM ('superuser', 'admin', 'doctor', 'patient');

CREATE TABLE users_profile (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'patient',
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE khusus superuser
  theme_config JSONB NOT NULL DEFAULT '{"mode":"light","accent":"champagne"}',
  menu_order JSONB NOT NULL DEFAULT '["dashboard","appointment","transaction","settings"]',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE rbac_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role user_role NOT NULL,
  module_key TEXT NOT NULL,
  can_create BOOLEAN NOT NULL DEFAULT FALSE,
  can_read BOOLEAN NOT NULL DEFAULT FALSE,
  can_update BOOLEAN NOT NULL DEFAULT FALSE,
  can_delete BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE(role, module_key)
);

-- 2. MASTER DETAILS
CREATE TABLE doctors_detail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users_profile(id) ON DELETE CASCADE,
  str_number TEXT,
  sip_number TEXT,
  specialization TEXT,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admins_detail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users_profile(id) ON DELETE CASCADE,
  position TEXT,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE patients_detail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users_profile(id) ON DELETE CASCADE,
  mr_number TEXT UNIQUE NOT NULL,
  birth_date DATE,
  gender TEXT CHECK (gender IN ('L', 'P')),
  phone TEXT,
  address TEXT,
  allergies TEXT,
  skin_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE treatments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL, -- Facial, Microdermabrasi, Peeling, Microneedle, Injection, Celluma, Electro Cauter, Suntik/Infus Vitamin
  sub_category TEXT,      -- Untuk Injection: Keloid, Acne, Botox, PDRN DNA Salmon, PN DNA Salmon, Skin Booster
  duration_minutes INT NOT NULL DEFAULT 30,
  base_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE product_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL, -- Oral, Cream, Serum, Facewash, Toner, Product Racikan
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT UNIQUE NOT NULL,
  category_id UUID NOT NULL REFERENCES product_categories(id),
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  sell_price NUMERIC(15,2) NOT NULL DEFAULT 0,
  stock_qty NUMERIC(15,2) NOT NULL DEFAULT 0,
  min_stock NUMERIC(15,2) NOT NULL DEFAULT 0,
  formula_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE bhp_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL, -- pcs, gram, ml, lembar
  unit_cost NUMERIC(15,2) NOT NULL DEFAULT 0,
  stock_qty NUMERIC(15,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE additional_fee_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL, -- Contoh: Transportasi
  default_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users_profile(id)
);

-- 3. SCHEDULES & APPOINTMENTS
CREATE TABLE doctor_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES doctors_detail(id) ON DELETE CASCADE,
  practice_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  slot_duration_min INT NOT NULL DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code TEXT UNIQUE NOT NULL,
  schedule_id UUID NOT NULL REFERENCES doctor_schedules(id),
  doctor_id UUID NOT NULL REFERENCES doctors_detail(id),
  patient_id UUID NOT NULL REFERENCES patients_detail(id),
  treatment_id UUID REFERENCES treatments(id),
  appointment_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'checked_in', 'in_treatment', 'completed', 'cancelled', 'no_show')),
  notes TEXT,
  created_by UUID REFERENCES users_profile(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_unique_active_slot 
ON appointments (doctor_id, appointment_date, start_time) 
WHERE status NOT IN ('cancelled', 'no_show');

-- 4. TRANSACTIONS, BHP USAGE, CASHFLOW & AUDIT
CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT UNIQUE NOT NULL,
  appointment_id UUID REFERENCES appointments(id),
  patient_id UUID NOT NULL REFERENCES patients_detail(id),
  doctor_id UUID REFERENCES doctors_detail(id),
  transaction_datetime TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  subtotal NUMERIC(15,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  additional_fee_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  bhp_cost_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'transfer', 'qris')),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'cancelled')),
  cash_received NUMERIC(15,2) DEFAULT 0,
  change_amount NUMERIC(15,2) DEFAULT 0,
  payment_reference TEXT,
  created_by UUID REFERENCES users_profile(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE transaction_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('treatment', 'product')),
  reference_id UUID NOT NULL,
  item_name_snapshot TEXT NOT NULL,
  qty NUMERIC(15,2) NOT NULL DEFAULT 1,
  unit_price_snapshot NUMERIC(15,2) NOT NULL,
  line_total NUMERIC(15,2) NOT NULL
);

CREATE TABLE transaction_bhp_usages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  bhp_id UUID NOT NULL REFERENCES bhp_items(id),
  bhp_name_snapshot TEXT NOT NULL,
  qty_used NUMERIC(15,2) NOT NULL,
  unit_cost_snapshot NUMERIC(15,2) NOT NULL,
  total_bhp_cost NUMERIC(15,2) NOT NULL
);

CREATE TABLE transaction_additional_fees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  fee_type_id UUID REFERENCES additional_fee_types(id),
  fee_name_snapshot TEXT NOT NULL,
  amount NUMERIC(15,2) NOT NULL
);

CREATE TABLE cashflow_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
  entry_datetime TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  flow_type TEXT NOT NULL CHECK (flow_type IN ('inflow', 'outflow_bhp')),
  payment_method TEXT,
  amount NUMERIC(15,2) NOT NULL,
  description TEXT
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name TEXT NOT NULL,
  record_id UUID NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
  old_values JSONB,
  new_values JSONB,
  performed_by UUID,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 6. PWA, INFRASTRUCTURE & ISO 27001/27005 CHECKLIST

1. **PWA Configuration:**

   * `manifest.webmanifest` dengan nama **Blossomé Clinic**, mode `standalone`, ikon lengkap, dan warna tema adaptif.

   * *Service Worker*: Cache-First untuk static assets (`/icons`, `/fonts`, `_next/static`); **Network-Only** untuk seluruh endpoint API/Supabase agar data medis & transaksi tidak bocor atau *stale*.

2. **Proxmox Dual-LXC Topology:**

   * **CT-App:** Next.js production server + reverse proxy internal (Nginx/Caddy).

   * **CT-Supabase:** Self-hosted Supabase stack terisolasi di jaringan internal Proxmox (port DB tidak diekspos publik).

   * **Cloudflare Tunnel:** Routing domain resmi **Blossomé Clinic** langsung ke gateway CT-App & endpoint publik Supabase yang terautentikasi.

3. **Security & Compliance (ISO/IEC 27001 & 27005):**

   * RLS aktif di 100% tabel publik.

   * *Rate limiting* pada endpoint login & reset password.

   * *Immutable audit logs* via PostgreSQL trigger pada `transactions`, `appointments`, dan `doctor_schedules`.

   * Backup harian terenkripsi (`pg_dump` + snapshot Proxmox CT).

4. **Recommended Folder Structure (Modular):**

   ```text
   src/
   ├── app/                  # Route pages (dashboard, appointment, transaction, settings, login)
   ├── components/
   │   ├── ui/               # Primitives (ConfirmDialog, DataTable, CurrencyInput, ThemeProvider)
   │   ├── dashboard/        # Role-based KPI cards & charts
   │   ├── appointment/      # SlotPicker (Admin/Patient) & PatientBookingList (Doctor)
   │   ├── transaction/      # OrderBuilder, BhpSelector, PaymentModal, InvoicePrintView
   │   └── settings/         # RbacMatrix, MenuSorter, FeeTypeManager, PasswordReset
   ├── hooks/                # useRealtimeTable, useRbac, useThemeConfig
   ├── lib/
   │   ├── supabase/         # client.ts, server.ts, middleware.ts
   │   ├── schemas/          # Zod schemas (shared validation)
   │   └── utils/            # currency.ts (precision math), invoice.ts, date.ts
   └── types/                # Generated Supabase & domain TypeScript interfaces
   ```