-- Blossomé Clinic Management System (BC-CMS v2.0)
-- Migration 008: Harga Modal (Cost Price) RBAC & Modul Fee / Penggajian Karyawan

-- 1. Cost & Sell Prices on Master Catalogs
ALTER TABLE treatments
  ADD COLUMN IF NOT EXISTS cost_price NUMERIC(14, 2) NOT NULL DEFAULT 0;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS cost_price NUMERIC(14, 2) NOT NULL DEFAULT 0;

ALTER TABLE bhp_items
  ADD COLUMN IF NOT EXISTS sell_price NUMERIC(14, 2) NOT NULL DEFAULT 0;

ALTER TABLE additional_fee_types
  ADD COLUMN IF NOT EXISTS cost_price NUMERIC(14, 2) NOT NULL DEFAULT 0;

-- 2. Master Perawat (Nurses Detail)
CREATE TABLE IF NOT EXISTS nurses_detail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users_profile(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  str_number TEXT NOT NULL,
  shift TEXT NOT NULL DEFAULT 'Pagi (09:00 - 17:00)',
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Snapshot columns on Transactions for Cost Price & Assigned Staff
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS nurse_id UUID REFERENCES nurses_detail(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS handled_by_admin_id UUID REFERENCES admins_detail(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS item_cost_total NUMERIC(14, 2) NOT NULL DEFAULT 0;

ALTER TABLE transaction_items
  ADD COLUMN IF NOT EXISTS unit_cost_snapshot NUMERIC(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS line_cost_total NUMERIC(14, 2) NOT NULL DEFAULT 0;

ALTER TABLE transaction_additional_fees
  ADD COLUMN IF NOT EXISTS unit_cost_snapshot NUMERIC(14, 2) NOT NULL DEFAULT 0;

-- 4. Expand Cashflow Ledger flow_type to include staff fee payouts
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cashflow_ledger_flow_type_check'
  ) THEN
    ALTER TABLE cashflow_ledger DROP CONSTRAINT cashflow_ledger_flow_type_check;
  END IF;
  ALTER TABLE cashflow_ledger
    ADD CONSTRAINT cashflow_ledger_flow_type_check
    CHECK (flow_type IN ('inflow', 'outflow_bhp', 'outflow_staff_fee'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 5. Staff Fee Rules & Monthly Payouts
CREATE TABLE IF NOT EXISTS staff_fee_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL,
  staff_role TEXT NOT NULL CHECK (staff_role IN ('doctor', 'nurse', 'admin')),
  staff_name TEXT NOT NULL,
  salary_scheme TEXT NOT NULL CHECK (salary_scheme IN ('monthly_net', 'commission_only', 'hybrid')) DEFAULT 'hybrid',
  base_monthly_salary NUMERIC(14, 2) NOT NULL DEFAULT 0,
  allowance_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  treatment_commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  product_commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  commission_basis TEXT NOT NULL CHECK (commission_basis IN ('revenue', 'gross_profit')) DEFAULT 'revenue',
  commission_scope TEXT NOT NULL CHECK (commission_scope IN ('assigned_only', 'all_clinic_sales')) DEFAULT 'assigned_only',
  apply_ppn BOOLEAN NOT NULL DEFAULT FALSE,
  ppn_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  apply_pph BOOLEAN NOT NULL DEFAULT FALSE,
  pph_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (staff_role, staff_id)
);

CREATE TABLE IF NOT EXISTS staff_fee_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slip_number TEXT UNIQUE NOT NULL,
  staff_id UUID NOT NULL,
  staff_role TEXT NOT NULL CHECK (staff_role IN ('doctor', 'nurse', 'admin')),
  staff_name TEXT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  salary_scheme TEXT NOT NULL CHECK (salary_scheme IN ('monthly_net', 'commission_only', 'hybrid')),
  base_salary_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
  allowance_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
  treatment_sales_base NUMERIC(14, 2) NOT NULL DEFAULT 0,
  treatment_commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  treatment_commission_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  product_sales_base NUMERIC(14, 2) NOT NULL DEFAULT 0,
  product_commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  product_commission_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  gross_payout NUMERIC(14, 2) NOT NULL DEFAULT 0,
  ppn_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ppn_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  pph_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  pph_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_payout NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('draft', 'paid')) DEFAULT 'draft',
  paid_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES users_profile(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tx_nurse_id ON transactions (nurse_id);
CREATE INDEX IF NOT EXISTS idx_tx_admin_id ON transactions (handled_by_admin_id);
CREATE INDEX IF NOT EXISTS idx_staff_fee_rules_role_staff ON staff_fee_rules (staff_role, staff_id);
CREATE INDEX IF NOT EXISTS idx_staff_fee_payouts_period ON staff_fee_payouts (period_start DESC, period_end DESC);

-- 6. RBAC default permissions for new modules
INSERT INTO rbac_permissions (role, module_key, can_create, can_read, can_update, can_delete)
VALUES
  ('superuser', 'nurses', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'pricing_cost', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'staff_fees', TRUE, TRUE, TRUE, TRUE),
  ('admin', 'nurses', TRUE, TRUE, TRUE, TRUE),
  ('admin', 'pricing_cost', TRUE, TRUE, TRUE, FALSE),
  ('admin', 'staff_fees', TRUE, TRUE, TRUE, TRUE),
  ('doctor', 'nurses', FALSE, TRUE, FALSE, FALSE),
  ('doctor', 'pricing_cost', FALSE, FALSE, FALSE, FALSE),
  ('doctor', 'staff_fees', FALSE, TRUE, FALSE, FALSE),
  ('patient', 'nurses', FALSE, FALSE, FALSE, FALSE),
  ('patient', 'pricing_cost', FALSE, FALSE, FALSE, FALSE),
  ('patient', 'staff_fees', FALSE, FALSE, FALSE, FALSE)
ON CONFLICT (role, module_key) DO NOTHING;

-- 7. Row Level Security for new tables
ALTER TABLE nurses_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_fee_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_fee_payouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nurses_read_authenticated ON nurses_detail;
CREATE POLICY nurses_read_authenticated ON nurses_detail
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS nurses_manage_admin ON nurses_detail;
CREATE POLICY nurses_manage_admin ON nurses_detail
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM users_profile up
      WHERE up.auth_user_id = auth.uid() AND up.role IN ('superuser', 'admin')
    )
  );

DROP POLICY IF EXISTS staff_fee_rules_read_staff ON staff_fee_rules;
CREATE POLICY staff_fee_rules_read_staff ON staff_fee_rules
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM users_profile up
      WHERE up.auth_user_id = auth.uid() AND up.role IN ('superuser', 'admin', 'doctor')
    )
  );

DROP POLICY IF EXISTS staff_fee_rules_manage_admin ON staff_fee_rules;
CREATE POLICY staff_fee_rules_manage_admin ON staff_fee_rules
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM users_profile up
      WHERE up.auth_user_id = auth.uid() AND up.role IN ('superuser', 'admin')
    )
  );

DROP POLICY IF EXISTS staff_fee_payouts_read_staff ON staff_fee_payouts;
CREATE POLICY staff_fee_payouts_read_staff ON staff_fee_payouts
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM users_profile up
      WHERE up.auth_user_id = auth.uid() AND up.role IN ('superuser', 'admin', 'doctor')
    )
  );

DROP POLICY IF EXISTS staff_fee_payouts_manage_admin ON staff_fee_payouts;
CREATE POLICY staff_fee_payouts_manage_admin ON staff_fee_payouts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM users_profile up
      WHERE up.auth_user_id = auth.uid() AND up.role IN ('superuser', 'admin')
    )
  );

-- Per-item performer attribution on transaction_items (Dokter / Perawat / Admin)
ALTER TABLE transaction_items
  ADD COLUMN IF NOT EXISTS performer_role TEXT CHECK (performer_role IN ('doctor', 'nurse', 'admin')),
  ADD COLUMN IF NOT EXISTS performer_id UUID,
  ADD COLUMN IF NOT EXISTS performer_name TEXT;

CREATE INDEX IF NOT EXISTS idx_tx_items_performer
  ON transaction_items(performer_role, performer_id);
