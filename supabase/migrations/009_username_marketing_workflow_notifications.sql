-- Blossomé Clinic Management System (BC-CMS v2.0)
-- Migration 009: Multi-Identifier Login (Username/Email/Phone), Marketing Role & Referral Fee,
--                End-to-End Sequential Workflow & Multi-Role Real-Time Notifications

-- 1. Expand user_role ENUM (must run outside transaction block)
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'nurse';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'marketing';

-- 2. Add username & phone to users_profile
ALTER TABLE users_profile
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';

-- Backfill username from email prefix safely
DO $$
DECLARE
  rec RECORD;
  base_uname TEXT;
  candidate TEXT;
  suffix INT;
BEGIN
  FOR rec IN
    SELECT id, email, full_name
    FROM users_profile
    WHERE username IS NULL OR username = ''
    ORDER BY created_at
  LOOP
    base_uname := LOWER(REGEXP_REPLACE(SPLIT_PART(rec.email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g'));
    IF LENGTH(base_uname) < 3 THEN
      base_uname := 'user_' || SUBSTRING(rec.id::TEXT, 1, 6);
    END IF;
    candidate := base_uname;
    suffix := 1;
    WHILE EXISTS (SELECT 1 FROM users_profile WHERE LOWER(username) = LOWER(candidate) AND id <> rec.id) LOOP
      suffix := suffix + 1;
      candidate := base_uname || suffix::TEXT;
    END LOOP;
    UPDATE users_profile SET username = candidate WHERE id = rec.id;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_profile_username_lower
  ON users_profile (LOWER(username))
  WHERE username IS NOT NULL AND username <> '';

-- 3. Master Marketing (marketers_detail) & Patient Referral link
CREATE TABLE IF NOT EXISTS marketers_detail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users_profile(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  referral_code TEXT UNIQUE NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  default_patient_fee NUMERIC(14, 2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE patients_detail
  ADD COLUMN IF NOT EXISTS referred_by_marketing_id UUID REFERENCES marketers_detail(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_patients_marketing_ref
  ON patients_detail (referred_by_marketing_id);

-- 4. Sequential Workflow columns & awaiting_payment status on appointments
ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS nurse_id UUID REFERENCES nurses_detail(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS treatment_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'appointments'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE appointments DROP CONSTRAINT %I', c_name);
  END LOOP;
  ALTER TABLE appointments
    ADD CONSTRAINT appointments_status_check
    CHECK (status IN ('booked', 'checked_in', 'in_treatment', 'awaiting_payment', 'completed', 'cancelled', 'no_show'));
END $$;

-- 5. Marketing Attribution on Transactions
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS marketing_id UUID REFERENCES marketers_detail(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tx_marketing_id ON transactions (marketing_id);

-- 6. Staff Fee Rules & Payouts for Marketing Referral Fees
ALTER TABLE staff_fee_rules
  ADD COLUMN IF NOT EXISTS patient_referral_fee NUMERIC(14, 2) NOT NULL DEFAULT 0;

ALTER TABLE staff_fee_payouts
  ADD COLUMN IF NOT EXISTS referral_patient_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS patient_referral_fee NUMERIC(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS referral_fee_amount NUMERIC(14, 2) NOT NULL DEFAULT 0;

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'staff_fee_rules'::regclass
      AND contype = 'c'
      AND (pg_get_constraintdef(oid) ILIKE '%staff_role%' OR pg_get_constraintdef(oid) ILIKE '%salary_scheme%')
  LOOP
    EXECUTE format('ALTER TABLE staff_fee_rules DROP CONSTRAINT %I', c_name);
  END LOOP;
  ALTER TABLE staff_fee_rules
    ADD CONSTRAINT staff_fee_rules_staff_role_check
    CHECK (staff_role IN ('doctor', 'nurse', 'admin', 'marketing'));
  ALTER TABLE staff_fee_rules
    ADD CONSTRAINT staff_fee_rules_salary_scheme_check
    CHECK (salary_scheme IN ('monthly_net', 'commission_only', 'hybrid', 'per_patient_referral'));
END $$;

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'staff_fee_payouts'::regclass
      AND contype = 'c'
      AND (pg_get_constraintdef(oid) ILIKE '%staff_role%' OR pg_get_constraintdef(oid) ILIKE '%salary_scheme%')
  LOOP
    EXECUTE format('ALTER TABLE staff_fee_payouts DROP CONSTRAINT %I', c_name);
  END LOOP;
  ALTER TABLE staff_fee_payouts
    ADD CONSTRAINT staff_fee_payouts_staff_role_check
    CHECK (staff_role IN ('doctor', 'nurse', 'admin', 'marketing'));
  ALTER TABLE staff_fee_payouts
    ADD CONSTRAINT staff_fee_payouts_salary_scheme_check
    CHECK (salary_scheme IN ('monthly_net', 'commission_only', 'hybrid', 'per_patient_referral'));
END $$;

-- 7. Clinic Notifications Table (Realtime Multi-Role)
CREATE TABLE IF NOT EXISTS clinic_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_role user_role NOT NULL,
  recipient_user_id UUID REFERENCES users_profile(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('booking', 'check_in', 'treatment_start', 'ready_billing', 'closed_bill')),
  appointment_id UUID REFERENCES appointments(id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES transactions(id) ON DELETE CASCADE,
  action_url TEXT NOT NULL DEFAULT '/appointment?tab=list',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON clinic_notifications (recipient_role, recipient_user_id, is_read, created_at DESC);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE clinic_notifications;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 8. Row Level Security Policies for New Tables & Roles
ALTER TABLE marketers_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS marketers_read_authenticated ON marketers_detail;
CREATE POLICY marketers_read_authenticated ON marketers_detail
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS marketers_manage_admin ON marketers_detail;
CREATE POLICY marketers_manage_admin ON marketers_detail
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM users_profile up
      WHERE up.auth_user_id = auth.uid() AND up.role IN ('superuser', 'admin')
    )
  );

DROP POLICY IF EXISTS notifications_select_own ON clinic_notifications;
CREATE POLICY notifications_select_own ON clinic_notifications
  FOR SELECT USING (
    is_superuser()
    OR recipient_user_id = get_my_profile_id()
    OR (recipient_user_id IS NULL AND recipient_role = get_my_role())
  );

DROP POLICY IF EXISTS notifications_insert_authenticated ON clinic_notifications;
CREATE POLICY notifications_insert_authenticated ON clinic_notifications
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS notifications_update_own ON clinic_notifications;
CREATE POLICY notifications_update_own ON clinic_notifications
  FOR UPDATE USING (
    is_superuser()
    OR recipient_user_id = get_my_profile_id()
    OR (recipient_user_id IS NULL AND recipient_role = get_my_role())
  );

DROP POLICY IF EXISTS appointments_nurse_marketing_select ON appointments;
CREATE POLICY appointments_nurse_marketing_select ON appointments
  FOR SELECT USING (
    get_my_role() = 'nurse'
    OR (
      get_my_role() = 'marketing'
      AND (
        created_by = get_my_profile_id()
        OR EXISTS (
          SELECT 1
          FROM patients_detail pd
          JOIN marketers_detail md ON md.id = pd.referred_by_marketing_id
          WHERE pd.id = appointments.patient_id AND md.user_id = get_my_profile_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS appointments_nurse_update ON appointments;
CREATE POLICY appointments_nurse_update ON appointments
  FOR UPDATE USING (get_my_role() = 'nurse');

DROP POLICY IF EXISTS transactions_nurse_marketing_select ON transactions;
CREATE POLICY transactions_nurse_marketing_select ON transactions
  FOR SELECT USING (
    (
      get_my_role() = 'nurse'
      AND EXISTS (
        SELECT 1 FROM nurses_detail nd
        WHERE nd.id = transactions.nurse_id AND nd.user_id = get_my_profile_id()
      )
    )
    OR (
      get_my_role() = 'marketing'
      AND (
        EXISTS (
          SELECT 1 FROM marketers_detail md
          WHERE md.id = transactions.marketing_id AND md.user_id = get_my_profile_id()
        )
        OR EXISTS (
          SELECT 1
          FROM patients_detail pd
          JOIN marketers_detail md ON md.id = pd.referred_by_marketing_id
          WHERE pd.id = transactions.patient_id AND md.user_id = get_my_profile_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS staff_fee_rules_read_staff ON staff_fee_rules;
CREATE POLICY staff_fee_rules_read_staff ON staff_fee_rules
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM users_profile up
      WHERE up.auth_user_id = auth.uid() AND up.role IN ('superuser', 'admin', 'doctor', 'nurse', 'marketing')
    )
  );

DROP POLICY IF EXISTS staff_fee_payouts_read_staff ON staff_fee_payouts;
CREATE POLICY staff_fee_payouts_read_staff ON staff_fee_payouts
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM users_profile up
      WHERE up.auth_user_id = auth.uid() AND up.role IN ('superuser', 'admin', 'doctor', 'nurse', 'marketing')
    )
  );

-- 9. RBAC Seed for marketers module & nurse/marketing roles
INSERT INTO rbac_permissions (role, module_key, can_create, can_read, can_update, can_delete) VALUES
  ('superuser', 'marketers', TRUE, TRUE, TRUE, TRUE),
  ('admin', 'marketers', TRUE, TRUE, TRUE, TRUE),
  ('doctor', 'marketers', FALSE, FALSE, FALSE, FALSE),
  ('patient', 'marketers', FALSE, FALSE, FALSE, FALSE),
  -- Nurse
  ('nurse', 'dashboard', FALSE, TRUE, FALSE, FALSE),
  ('nurse', 'appointment', FALSE, TRUE, TRUE, FALSE),
  ('nurse', 'transaction', FALSE, TRUE, FALSE, FALSE),
  ('nurse', 'staff_fees', FALSE, TRUE, FALSE, FALSE),
  ('nurse', 'reports', FALSE, FALSE, FALSE, FALSE),
  ('nurse', 'doctors', FALSE, TRUE, FALSE, FALSE),
  ('nurse', 'admins', FALSE, FALSE, FALSE, FALSE),
  ('nurse', 'nurses', FALSE, TRUE, FALSE, FALSE),
  ('nurse', 'marketers', FALSE, FALSE, FALSE, FALSE),
  ('nurse', 'patients', FALSE, TRUE, FALSE, FALSE),
  ('nurse', 'treatments', FALSE, TRUE, FALSE, FALSE),
  ('nurse', 'products', FALSE, TRUE, FALSE, FALSE),
  ('nurse', 'bhp', FALSE, TRUE, FALSE, FALSE),
  ('nurse', 'additional_fees', FALSE, FALSE, FALSE, FALSE),
  ('nurse', 'pricing_cost', FALSE, FALSE, FALSE, FALSE),
  ('nurse', 'users', FALSE, FALSE, FALSE, FALSE),
  ('nurse', 'settings', FALSE, TRUE, TRUE, FALSE),
  ('nurse', 'rbac', FALSE, FALSE, FALSE, FALSE),
  -- Marketing
  ('marketing', 'dashboard', FALSE, TRUE, FALSE, FALSE),
  ('marketing', 'appointment', TRUE, TRUE, FALSE, FALSE),
  ('marketing', 'transaction', FALSE, TRUE, FALSE, FALSE),
  ('marketing', 'staff_fees', FALSE, TRUE, FALSE, FALSE),
  ('marketing', 'reports', FALSE, FALSE, FALSE, FALSE),
  ('marketing', 'doctors', FALSE, TRUE, FALSE, FALSE),
  ('marketing', 'admins', FALSE, FALSE, FALSE, FALSE),
  ('marketing', 'nurses', FALSE, FALSE, FALSE, FALSE),
  ('marketing', 'marketers', FALSE, TRUE, FALSE, FALSE),
  ('marketing', 'patients', TRUE, TRUE, TRUE, FALSE),
  ('marketing', 'treatments', FALSE, TRUE, FALSE, FALSE),
  ('marketing', 'products', FALSE, FALSE, FALSE, FALSE),
  ('marketing', 'bhp', FALSE, FALSE, FALSE, FALSE),
  ('marketing', 'additional_fees', FALSE, FALSE, FALSE, FALSE),
  ('marketing', 'pricing_cost', FALSE, FALSE, FALSE, FALSE),
  ('marketing', 'users', FALSE, FALSE, FALSE, FALSE),
  ('marketing', 'settings', FALSE, TRUE, TRUE, FALSE),
  ('marketing', 'rbac', FALSE, FALSE, FALSE, FALSE)
ON CONFLICT (role, module_key) DO NOTHING;

-- 10. Multi-Identifier Login Resolver RPC (username, email, or phone -> email)
CREATE OR REPLACE FUNCTION resolve_login_email(p_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw TEXT := TRIM(COALESCE(p_identifier, ''));
  v_lower TEXT := LOWER(v_raw);
  v_digits TEXT := REGEXP_REPLACE(v_raw, '[^0-9]', '', 'g');
  v_phone TEXT;
  v_email TEXT;
BEGIN
  IF v_raw = '' THEN
    RETURN NULL;
  END IF;

  IF v_digits ~ '^62[0-9]{7,}$' THEN
    v_phone := '0' || SUBSTRING(v_digits FROM 3);
  ELSIF v_digits ~ '^8[0-9]{7,}$' THEN
    v_phone := '0' || v_digits;
  ELSE
    v_phone := v_digits;
  END IF;

  SELECT up.email INTO v_email
  FROM users_profile up
  WHERE up.is_active = TRUE
    AND (
      LOWER(up.email) = v_lower
      OR (up.username IS NOT NULL AND LOWER(up.username) = v_lower)
      OR (
        v_phone <> '' AND LENGTH(v_phone) >= 8 AND (
          REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(up.phone, ''), '[^0-9]', '', 'g'), '^62', '0') = v_phone
          OR EXISTS (SELECT 1 FROM doctors_detail d WHERE d.user_id = up.id AND REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(d.phone, ''), '[^0-9]', '', 'g'), '^62', '0') = v_phone)
          OR EXISTS (SELECT 1 FROM admins_detail a WHERE a.user_id = up.id AND REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(a.phone, ''), '[^0-9]', '', 'g'), '^62', '0') = v_phone)
          OR EXISTS (SELECT 1 FROM nurses_detail n WHERE n.user_id = up.id AND REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(n.phone, ''), '[^0-9]', '', 'g'), '^62', '0') = v_phone)
          OR EXISTS (SELECT 1 FROM marketers_detail m WHERE m.user_id = up.id AND REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(m.phone, ''), '[^0-9]', '', 'g'), '^62', '0') = v_phone)
          OR EXISTS (SELECT 1 FROM patients_detail p WHERE p.user_id = up.id AND REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(p.phone, ''), '[^0-9]', '', 'g'), '^62', '0') = v_phone)
        )
      )
    )
  LIMIT 1;

  RETURN v_email;
END;
$$;

-- 11. Update create_booking_atomic to notify Doctor, Admin, and Nurse
CREATE OR REPLACE FUNCTION create_booking_atomic(
  p_schedule_id UUID,
  p_doctor_id UUID,
  p_patient_id UUID,
  p_treatment_id UUID,
  p_appointment_date DATE,
  p_start_time TIME,
  p_end_time TIME,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID;
  v_actor_role user_role;
  v_sched doctor_schedules%ROWTYPE;
  v_seq INT;
  v_wib_date TEXT;
  v_booking_code TEXT;
  v_created appointments%ROWTYPE;
  v_doc_user_id UUID;
  v_doc_name TEXT;
  v_pat_name TEXT;
  v_time_label TEXT;
BEGIN
  SELECT id, role INTO v_actor, v_actor_role
  FROM users_profile
  WHERE auth_user_id = auth.uid()
  LIMIT 1;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_actor_role = 'patient' THEN
    IF NOT EXISTS (
      SELECT 1 FROM patients_detail pd WHERE pd.id = p_patient_id AND pd.user_id = v_actor
    ) THEN
      RAISE EXCEPTION 'Patient can only book for their own profile';
    END IF;
  END IF;

  SELECT * INTO v_sched
  FROM doctor_schedules
  WHERE id = p_schedule_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Jadwal praktik tidak ditemukan';
  END IF;

  IF v_sched.status <> 'available' THEN
    RAISE EXCEPTION 'Jadwal praktik dokter sedang ditutup';
  END IF;

  IF v_sched.doctor_id <> p_doctor_id OR v_sched.practice_date <> p_appointment_date THEN
    RAISE EXCEPTION 'Data jadwal tidak cocok dengan dokter atau tanggal';
  END IF;

  IF p_start_time < v_sched.start_time OR p_end_time > v_sched.end_time OR p_end_time <= p_start_time THEN
    RAISE EXCEPTION 'Jam slot berada di luar jam praktik dokter';
  END IF;

  IF EXISTS (
    SELECT 1 FROM appointments
    WHERE doctor_id = p_doctor_id
      AND appointment_date = p_appointment_date
      AND start_time = p_start_time
      AND status NOT IN ('cancelled', 'no_show')
  ) THEN
    RAISE EXCEPTION 'Slot sudah terisi oleh pasien lain';
  END IF;

  v_wib_date := to_char(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD');
  SELECT COUNT(*) + 1 INTO v_seq
  FROM appointments
  WHERE booking_code LIKE 'BK-' || v_wib_date || '-%';

  v_booking_code := 'BK-' || v_wib_date || '-' || LPAD(v_seq::TEXT, 4, '0');

  INSERT INTO appointments (
    booking_code,
    schedule_id,
    doctor_id,
    patient_id,
    treatment_id,
    appointment_date,
    start_time,
    end_time,
    status,
    notes,
    created_by
  ) VALUES (
    v_booking_code,
    p_schedule_id,
    p_doctor_id,
    p_patient_id,
    p_treatment_id,
    p_appointment_date,
    p_start_time,
    p_end_time,
    'booked',
    p_notes,
    v_actor
  )
  RETURNING * INTO v_created;

  SELECT d.user_id, COALESCE(up.full_name, 'Dokter')
  INTO v_doc_user_id, v_doc_name
  FROM doctors_detail d
  LEFT JOIN users_profile up ON up.id = d.user_id
  WHERE d.id = p_doctor_id;

  SELECT COALESCE(up.full_name, 'Pasien')
  INTO v_pat_name
  FROM patients_detail p
  LEFT JOIN users_profile up ON up.id = p.user_id
  WHERE p.id = p_patient_id;

  v_time_label := to_char(p_appointment_date, 'YYYY-MM-DD') || ' ' || to_char(p_start_time, 'HH24:MI') || ' WIB';

  INSERT INTO clinic_notifications (recipient_role, recipient_user_id, title, message, category, appointment_id, action_url)
  VALUES
    ('doctor', v_doc_user_id, 'Booking Baru', v_pat_name || ' dijadwalkan pada ' || v_time_label || ' (' || v_booking_code || ').', 'booking', v_created.id, '/appointment?tab=list'),
    ('admin', NULL, 'Booking Baru', v_pat_name || ' booking dengan ' || v_doc_name || ' (' || v_time_label || ').', 'booking', v_created.id, '/appointment?tab=list'),
    ('nurse', NULL, 'Booking Baru', 'Siapkan tindakan untuk ' || v_pat_name || ' bersama ' || v_doc_name || ' (' || v_time_label || ').', 'booking', v_created.id, '/appointment?tab=list');

  RETURN to_jsonb(v_created);
END;
$$;

-- 12. Update finalize_transaction_atomic for nurse/admin/marketing + Closed Bill notifications
CREATE OR REPLACE FUNCTION finalize_transaction_atomic(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID;
  v_actor_role user_role;
  v_patient_id UUID;
  v_doctor_id UUID;
  v_nurse_id UUID;
  v_admin_id UUID;
  v_marketing_id UUID;
  v_appointment_id UUID;
  v_discount NUMERIC(15,2);
  v_payment_method TEXT;
  v_cash_received NUMERIC(15,2);
  v_payment_ref TEXT;
  v_subtotal NUMERIC(15,2) := 0;
  v_fee_total NUMERIC(15,2) := 0;
  v_bhp_total NUMERIC(15,2) := 0;
  v_item_cost_total NUMERIC(15,2) := 0;
  v_grand_total NUMERIC(15,2) := 0;
  v_change NUMERIC(15,2) := 0;
  v_wib_date TEXT;
  v_seq INT;
  v_invoice_no TEXT;
  v_tx transactions%ROWTYPE;
  v_item JSONB;
  v_bhp JSONB;
  v_fee JSONB;
  v_treat treatments%ROWTYPE;
  v_prod products%ROWTYPE;
  v_bhp_row bhp_items%ROWTYPE;
  v_fee_row additional_fee_types%ROWTYPE;
  v_qty NUMERIC(15,2);
  v_line NUMERIC(15,2);
  v_line_cost NUMERIC(15,2);
  v_fee_amt NUMERIC(15,2);
  v_perf_role TEXT;
  v_perf_id UUID;
  v_perf_name TEXT;
  v_pat_user_id UUID;
  v_pat_name TEXT;
  v_doc_user_id UUID;
  v_mkt_user_id UUID;
BEGIN
  SELECT id, role INTO v_actor, v_actor_role
  FROM users_profile
  WHERE auth_user_id = auth.uid()
  LIMIT 1;

  IF v_actor IS NULL OR v_actor_role NOT IN ('superuser', 'admin', 'doctor') THEN
    RAISE EXCEPTION 'Unauthorized role for transaction finalization';
  END IF;

  v_patient_id := (p_payload->>'patient_id')::UUID;
  v_doctor_id := NULLIF(p_payload->>'doctor_id', '')::UUID;
  v_nurse_id := NULLIF(p_payload->>'nurse_id', '')::UUID;
  v_admin_id := NULLIF(p_payload->>'handled_by_admin_id', '')::UUID;
  v_marketing_id := NULLIF(p_payload->>'marketing_id', '')::UUID;
  v_appointment_id := NULLIF(p_payload->>'appointment_id', '')::UUID;
  v_discount := ROUND(COALESCE((p_payload->>'discount_amount')::NUMERIC, 0), 2);
  v_payment_method := p_payload->>'payment_method';
  v_cash_received := ROUND(COALESCE((p_payload->>'cash_received')::NUMERIC, 0), 2);
  v_payment_ref := NULLIF(p_payload->>'payment_reference', '');

  IF v_marketing_id IS NULL THEN
    SELECT referred_by_marketing_id INTO v_marketing_id
    FROM patients_detail
    WHERE id = v_patient_id;
  END IF;

  IF v_discount < 0 THEN
    RAISE EXCEPTION 'Diskon tidak boleh bernilai negatif';
  END IF;

  IF jsonb_array_length(COALESCE(p_payload->'items', '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'Minimal satu item treatment atau produk wajib dipilih';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
    v_qty := ROUND((v_item->>'qty')::NUMERIC, 2);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Kuantitas item harus lebih besar dari 0';
    END IF;

    IF v_item->>'item_type' = 'treatment' THEN
      SELECT * INTO v_treat FROM treatments WHERE id = (v_item->>'reference_id')::UUID;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Treatment tidak ditemukan';
      END IF;
      v_line := ROUND(v_treat.base_price * v_qty, 2);
      v_subtotal := v_subtotal + v_line;
      v_item_cost_total := v_item_cost_total + ROUND(COALESCE(v_treat.cost_price, 0) * v_qty, 2);
    ELSIF v_item->>'item_type' = 'product' THEN
      SELECT * INTO v_prod FROM products WHERE id = (v_item->>'reference_id')::UUID FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Produk tidak ditemukan';
      END IF;
      IF v_prod.stock_qty < v_qty THEN
        RAISE EXCEPTION 'Stok produk % tidak mencukupi (tersedia: %)', v_prod.name, v_prod.stock_qty;
      END IF;
      v_line := ROUND(v_prod.sell_price * v_qty, 2);
      v_subtotal := v_subtotal + v_line;
      v_item_cost_total := v_item_cost_total + ROUND(COALESCE(v_prod.cost_price, 0) * v_qty, 2);
    ELSE
      RAISE EXCEPTION 'Tipe item tidak valid';
    END IF;
  END LOOP;

  FOR v_fee IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'additional_fees', '[]'::jsonb)) LOOP
    v_fee_amt := ROUND((v_fee->>'amount')::NUMERIC, 2);
    IF v_fee_amt < 0 THEN
      RAISE EXCEPTION 'Biaya tambahan tidak boleh negatif';
    END IF;
    v_fee_total := v_fee_total + v_fee_amt;
  END LOOP;

  FOR v_bhp IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'bhp_usages', '[]'::jsonb)) LOOP
    v_qty := ROUND((v_bhp->>'qty_used')::NUMERIC, 2);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Pemakaian BHP harus lebih besar dari 0';
    END IF;
    SELECT * INTO v_bhp_row FROM bhp_items WHERE id = (v_bhp->>'bhp_id')::UUID FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item BHP tidak ditemukan';
    END IF;
    IF v_bhp_row.stock_qty < v_qty THEN
      RAISE EXCEPTION 'Stok BHP % tidak mencukupi (tersedia: %)', v_bhp_row.name, v_bhp_row.stock_qty;
    END IF;
    v_bhp_total := v_bhp_total + ROUND(v_bhp_row.unit_cost * v_qty, 2);
  END LOOP;

  v_grand_total := GREATEST(0, ROUND(v_subtotal + v_fee_total - v_discount, 2));

  IF v_payment_method = 'cash' THEN
    IF v_cash_received < v_grand_total THEN
      RAISE EXCEPTION 'Nominal tunai kurang dari Grand Total';
    END IF;
    v_change := ROUND(v_cash_received - v_grand_total, 2);
  ELSIF v_payment_method IN ('transfer', 'qris') THEN
    IF v_payment_ref IS NULL THEN
      RAISE EXCEPTION 'Nomor referensi pembayaran wajib diisi untuk Transfer/QRIS';
    END IF;
    v_cash_received := v_grand_total;
    v_change := 0;
  ELSE
    RAISE EXCEPTION 'Metode pembayaran tidak valid';
  END IF;

  v_wib_date := to_char(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD');
  SELECT COUNT(*) + 1 INTO v_seq
  FROM transactions
  WHERE invoice_number LIKE 'INV/BC/' || v_wib_date || '/%';

  v_invoice_no := 'INV/BC/' || v_wib_date || '/' || LPAD(v_seq::TEXT, 4, '0');

  INSERT INTO transactions (
    invoice_number,
    appointment_id,
    patient_id,
    doctor_id,
    nurse_id,
    handled_by_admin_id,
    marketing_id,
    transaction_datetime,
    subtotal,
    discount_amount,
    additional_fee_total,
    grand_total,
    item_cost_total,
    bhp_cost_total,
    payment_method,
    payment_status,
    cash_received,
    change_amount,
    payment_reference,
    created_by
  ) VALUES (
    v_invoice_no,
    v_appointment_id,
    v_patient_id,
    v_doctor_id,
    v_nurse_id,
    v_admin_id,
    v_marketing_id,
    NOW(),
    v_subtotal,
    v_discount,
    v_fee_total,
    v_grand_total,
    v_item_cost_total,
    v_bhp_total,
    v_payment_method,
    'paid',
    v_cash_received,
    v_change,
    v_payment_ref,
    v_actor
  )
  RETURNING * INTO v_tx;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
    v_qty := ROUND((v_item->>'qty')::NUMERIC, 2);
    v_perf_role := NULLIF(v_item->>'performer_role', '');
    v_perf_id := NULLIF(v_item->>'performer_id', '')::UUID;
    v_perf_name := NULLIF(v_item->>'performer_name', '');

    IF v_item->>'item_type' = 'treatment' THEN
      SELECT * INTO v_treat FROM treatments WHERE id = (v_item->>'reference_id')::UUID;
      v_line := ROUND(v_treat.base_price * v_qty, 2);
      v_line_cost := ROUND(COALESCE(v_treat.cost_price, 0) * v_qty, 2);
      INSERT INTO transaction_items (
        transaction_id, item_type, reference_id, item_name_snapshot, qty,
        unit_price_snapshot, unit_cost_snapshot, line_total, line_cost_total,
        performer_role, performer_id, performer_name
      ) VALUES (
        v_tx.id, 'treatment', v_treat.id, v_treat.name, v_qty,
        v_treat.base_price, COALESCE(v_treat.cost_price, 0), v_line, v_line_cost,
        v_perf_role, v_perf_id, v_perf_name
      );
    ELSE
      SELECT * INTO v_prod FROM products WHERE id = (v_item->>'reference_id')::UUID;
      v_line := ROUND(v_prod.sell_price * v_qty, 2);
      v_line_cost := ROUND(COALESCE(v_prod.cost_price, 0) * v_qty, 2);
      UPDATE products SET stock_qty = ROUND(stock_qty - v_qty, 2) WHERE id = v_prod.id;
      INSERT INTO transaction_items (
        transaction_id, item_type, reference_id, item_name_snapshot, qty,
        unit_price_snapshot, unit_cost_snapshot, line_total, line_cost_total,
        performer_role, performer_id, performer_name
      ) VALUES (
        v_tx.id, 'product', v_prod.id, v_prod.name, v_qty,
        v_prod.sell_price, COALESCE(v_prod.cost_price, 0), v_line, v_line_cost,
        v_perf_role, v_perf_id, v_perf_name
      );
    END IF;
  END LOOP;

  FOR v_bhp IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'bhp_usages', '[]'::jsonb)) LOOP
    v_qty := ROUND((v_bhp->>'qty_used')::NUMERIC, 2);
    SELECT * INTO v_bhp_row FROM bhp_items WHERE id = (v_bhp->>'bhp_id')::UUID;
    v_line := ROUND(v_bhp_row.unit_cost * v_qty, 2);
    UPDATE bhp_items SET stock_qty = ROUND(stock_qty - v_qty, 2) WHERE id = v_bhp_row.id;
    INSERT INTO transaction_bhp_usages (
      transaction_id, bhp_id, bhp_name_snapshot, qty_used, unit_cost_snapshot, total_bhp_cost
    ) VALUES (
      v_tx.id, v_bhp_row.id, v_bhp_row.name, v_qty, v_bhp_row.unit_cost, v_line
    );
  END LOOP;

  FOR v_fee IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'additional_fees', '[]'::jsonb)) LOOP
    v_fee_amt := ROUND((v_fee->>'amount')::NUMERIC, 2);
    SELECT * INTO v_fee_row FROM additional_fee_types WHERE id = (v_fee->>'fee_type_id')::UUID;
    INSERT INTO transaction_additional_fees (
      transaction_id, fee_type_id, fee_name_snapshot, unit_cost_snapshot, amount
    ) VALUES (
      v_tx.id, v_fee_row.id, COALESCE(v_fee_row.name, v_fee->>'fee_name'), COALESCE(v_fee_row.cost_price, 0), v_fee_amt
    );
  END LOOP;

  INSERT INTO cashflow_ledger (
    transaction_id, entry_datetime, flow_type, payment_method, amount, description
  ) VALUES (
    v_tx.id, NOW(), 'inflow', v_payment_method, v_grand_total,
    'Pembayaran Invoice ' || v_invoice_no
  );

  IF v_bhp_total > 0 THEN
    INSERT INTO cashflow_ledger (
      transaction_id, entry_datetime, flow_type, payment_method, amount, description
    ) VALUES (
      v_tx.id, NOW(), 'outflow_bhp', NULL, v_bhp_total,
      'Beban BHP Tindakan ' || v_invoice_no
    );
  END IF;

  IF v_appointment_id IS NOT NULL THEN
    UPDATE appointments
    SET status = 'completed',
        nurse_id = COALESCE(nurse_id, v_nurse_id),
        treatment_completed_at = COALESCE(treatment_completed_at, NOW()),
        closed_at = NOW()
    WHERE id = v_appointment_id AND status NOT IN ('cancelled', 'no_show');
  END IF;

  SELECT p.user_id, COALESCE(up.full_name, 'Pasien')
  INTO v_pat_user_id, v_pat_name
  FROM patients_detail p
  LEFT JOIN users_profile up ON up.id = p.user_id
  WHERE p.id = v_patient_id;

  IF v_pat_user_id IS NOT NULL THEN
    INSERT INTO clinic_notifications (recipient_role, recipient_user_id, title, message, category, appointment_id, transaction_id, action_url)
    VALUES ('patient', v_pat_user_id, 'Closed Bill Selesai', 'Pembayaran ' || v_invoice_no || ' telah lunas.', 'closed_bill', v_appointment_id, v_tx.id, '/transaction?tab=history');
  END IF;

  IF v_doctor_id IS NOT NULL THEN
    SELECT user_id INTO v_doc_user_id FROM doctors_detail WHERE id = v_doctor_id;
    IF v_doc_user_id IS NOT NULL THEN
      INSERT INTO clinic_notifications (recipient_role, recipient_user_id, title, message, category, appointment_id, transaction_id, action_url)
      VALUES ('doctor', v_doc_user_id, 'Closed Bill Pasien', 'Tagihan ' || v_pat_name || ' (' || v_invoice_no || ') telah lunas.', 'closed_bill', v_appointment_id, v_tx.id, '/transaction?tab=history');
    END IF;
  END IF;

  IF v_marketing_id IS NOT NULL THEN
    SELECT user_id INTO v_mkt_user_id FROM marketers_detail WHERE id = v_marketing_id;
    INSERT INTO clinic_notifications (recipient_role, recipient_user_id, title, message, category, appointment_id, transaction_id, action_url)
    VALUES ('marketing', v_mkt_user_id, 'Fee Pasien Closed Bill', v_pat_name || ' telah closed bill (' || v_invoice_no || '). Fee referral tercatat.', 'closed_bill', v_appointment_id, v_tx.id, '/staff-fees?tab=summary');
  END IF;

  RETURN to_jsonb(v_tx);
END;
$$;

-- 13. Ensure schema & function grants for PostgREST / Supabase
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION resolve_login_email(TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
