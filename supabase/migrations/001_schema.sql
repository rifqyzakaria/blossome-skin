-- Blossomé Clinic Management System (BC-CMS v2.0)
-- Migration 001: Core Schema Blueprint (PostgreSQL / Supabase)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFILES & RBAC
CREATE TYPE user_role AS ENUM ('superuser', 'admin', 'doctor', 'patient');

CREATE TABLE users_profile (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'patient',
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE khusus superuser
  theme_config JSONB NOT NULL DEFAULT '{"mode":"light","accent":"champagne"}',
  menu_order JSONB NOT NULL DEFAULT '["dashboard","appointment","transaction","master","settings"]',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_users_profile_updated_at
  BEFORE UPDATE ON users_profile
  FOR EACH ROW
  EXECUTE FUNCTION fn_set_updated_at();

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
  title TEXT,
  str_number TEXT,
  sip_number TEXT,
  specialization TEXT,
  competencies TEXT[] NOT NULL DEFAULT '{}',
  phone TEXT,
  email TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admins_detail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users_profile(id) ON DELETE CASCADE,
  position TEXT,
  shift TEXT,
  phone TEXT,
  email TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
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
  clinical_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE treatments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'Facial',
    'Microdermabrasi',
    'Peeling',
    'Microneedle',
    'Injection',
    'Celluma',
    'Electro Cauter',
    'Suntik / Infus Vitamin'
  )),
  sub_category TEXT CHECK (
    sub_category IS NULL OR sub_category IN (
      'Keloid',
      'Acne',
      'Botox',
      'PDRN DNA Salmon',
      'PN DNA Salmon',
      'Skin Booster'
    )
  ),
  duration_minutes INT NOT NULL DEFAULT 30 CHECK (duration_minutes > 0),
  base_price NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (base_price >= 0),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_injection_subcategory CHECK (
    (category = 'Injection' AND sub_category IS NOT NULL)
    OR (category <> 'Injection' AND sub_category IS NULL)
  )
);

CREATE TABLE product_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT UNIQUE NOT NULL,
  category_id UUID NOT NULL REFERENCES product_categories(id),
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  sell_price NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (sell_price >= 0),
  stock_qty NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  min_stock NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  formula_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE bhp_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL CHECK (unit IN ('pcs', 'gram', 'ml', 'lembar')),
  unit_cost NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  stock_qty NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE additional_fee_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  default_amount NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (default_amount >= 0),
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
  slot_duration_min INT NOT NULL DEFAULT 30 CHECK (slot_duration_min >= 10),
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_schedule_time_window CHECK (end_time > start_time)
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
  qty NUMERIC(15,2) NOT NULL DEFAULT 1 CHECK (qty > 0),
  unit_price_snapshot NUMERIC(15,2) NOT NULL,
  line_total NUMERIC(15,2) NOT NULL
);

CREATE TABLE transaction_bhp_usages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  bhp_id UUID NOT NULL REFERENCES bhp_items(id),
  bhp_name_snapshot TEXT NOT NULL,
  qty_used NUMERIC(15,2) NOT NULL CHECK (qty_used > 0),
  unit_cost_snapshot NUMERIC(15,2) NOT NULL,
  total_bhp_cost NUMERIC(15,2) NOT NULL
);

CREATE TABLE transaction_additional_fees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  fee_type_id UUID REFERENCES additional_fee_types(id),
  fee_name_snapshot TEXT NOT NULL,
  amount NUMERIC(15,2) NOT NULL CHECK (amount >= 0)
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

-- Enable Realtime publications for live sync
ALTER PUBLICATION supabase_realtime ADD TABLE doctor_schedules;
ALTER PUBLICATION supabase_realtime ADD TABLE appointments;
ALTER PUBLICATION supabase_realtime ADD TABLE transactions;
ALTER PUBLICATION supabase_realtime ADD TABLE cashflow_ledger;
ALTER PUBLICATION supabase_realtime ADD TABLE products;
ALTER PUBLICATION supabase_realtime ADD TABLE bhp_items;
