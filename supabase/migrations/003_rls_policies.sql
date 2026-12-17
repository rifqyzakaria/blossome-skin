-- Blossomé Clinic Management System (BC-CMS v2.0)
-- Migration 003: Row Level Security (RLS) & Superuser Isolation

-- Security helper functions
CREATE OR REPLACE FUNCTION get_my_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM users_profile WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION get_my_role()
RETURNS user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM users_profile WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION is_superuser()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT role = 'superuser' FROM users_profile WHERE auth_user_id = auth.uid() LIMIT 1), FALSE);
$$;

CREATE OR REPLACE FUNCTION has_module_permission(p_module TEXT, p_action TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role user_role;
  v_allowed BOOLEAN := FALSE;
BEGIN
  v_role := get_my_role();
  IF v_role IS NULL THEN
    RETURN FALSE;
  END IF;
  IF v_role = 'superuser' THEN
    RETURN TRUE;
  END IF;

  SELECT CASE p_action
    WHEN 'create' THEN can_create
    WHEN 'read' THEN can_read
    WHEN 'update' THEN can_update
    WHEN 'delete' THEN can_delete
    ELSE FALSE
  END
  INTO v_allowed
  FROM rbac_permissions
  WHERE role = v_role AND module_key = p_module;

  RETURN COALESCE(v_allowed, FALSE);
END;
$$;

-- Enable RLS on 100% of public tables
ALTER TABLE users_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE rbac_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctors_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE admins_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE patients_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE treatments ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE bhp_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE additional_fee_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_bhp_usages ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_additional_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE cashflow_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. users_profile (Superuser strictly hidden from all non-superusers)
CREATE POLICY users_profile_select ON users_profile
  FOR SELECT USING (
    is_superuser()
    OR (is_hidden = FALSE AND (
      auth_user_id = auth.uid()
      OR get_my_role() IN ('admin', 'doctor')
      OR EXISTS (SELECT 1 FROM doctors_detail d WHERE d.user_id = users_profile.id)
    ))
  );

CREATE POLICY users_profile_update_own ON users_profile
  FOR UPDATE USING (
    is_superuser() OR (auth_user_id = auth.uid() AND is_hidden = FALSE)
  )
  WITH CHECK (
    is_superuser() OR (auth_user_id = auth.uid() AND is_hidden = FALSE)
  );

CREATE POLICY users_profile_insert_superuser ON users_profile
  FOR INSERT WITH CHECK (is_superuser() OR has_module_permission('patients', 'create'));

-- 2. rbac_permissions (Read for authenticated; write ONLY superuser)
CREATE POLICY rbac_select ON rbac_permissions
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY rbac_write_superuser ON rbac_permissions
  FOR ALL USING (is_superuser()) WITH CHECK (is_superuser());

-- 3. doctors_detail
CREATE POLICY doctors_select ON doctors_detail
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY doctors_write ON doctors_detail
  FOR ALL USING (has_module_permission('doctors', 'update') OR is_superuser())
  WITH CHECK (has_module_permission('doctors', 'create') OR is_superuser());

-- 4. admins_detail (Non-superusers cannot see hidden superusers)
CREATE POLICY admins_select ON admins_detail
  FOR SELECT USING (
    is_superuser()
    OR (get_my_role() = 'admin' AND EXISTS (
      SELECT 1 FROM users_profile up WHERE up.id = admins_detail.user_id AND up.is_hidden = FALSE
    ))
  );

CREATE POLICY admins_write ON admins_detail
  FOR ALL USING (has_module_permission('admins', 'update') OR is_superuser())
  WITH CHECK (has_module_permission('admins', 'create') OR is_superuser());

-- 5. patients_detail
CREATE POLICY patients_select ON patients_detail
  FOR SELECT USING (
    is_superuser()
    OR get_my_role() IN ('admin', 'doctor')
    OR user_id = get_my_profile_id()
  );

CREATE POLICY patients_insert ON patients_detail
  FOR INSERT WITH CHECK (
    is_superuser() OR has_module_permission('patients', 'create')
  );

CREATE POLICY patients_update ON patients_detail
  FOR UPDATE USING (
    is_superuser()
    OR has_module_permission('patients', 'update')
    OR user_id = get_my_profile_id()
  );

-- 6. treatments, product_categories, products, bhp_items
CREATE POLICY treatments_select ON treatments FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY treatments_write ON treatments FOR ALL
  USING (has_module_permission('treatments', 'update') OR is_superuser())
  WITH CHECK (has_module_permission('treatments', 'create') OR is_superuser());

CREATE POLICY prod_cat_select ON product_categories FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY prod_cat_write ON product_categories FOR ALL
  USING (has_module_permission('products', 'update') OR is_superuser())
  WITH CHECK (has_module_permission('products', 'create') OR is_superuser());

CREATE POLICY products_select ON products FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY products_write ON products FOR ALL
  USING (has_module_permission('products', 'update') OR is_superuser())
  WITH CHECK (has_module_permission('products', 'create') OR is_superuser());

CREATE POLICY bhp_select ON bhp_items FOR SELECT USING (
  is_superuser() OR get_my_role() IN ('admin', 'doctor')
);
CREATE POLICY bhp_write ON bhp_items FOR ALL
  USING (has_module_permission('bhp', 'update') OR is_superuser())
  WITH CHECK (has_module_permission('bhp', 'create') OR is_superuser());

-- 7. additional_fee_types (Writable ONLY by Superuser)
CREATE POLICY fees_select ON additional_fee_types FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY fees_write_superuser ON additional_fee_types FOR ALL
  USING (is_superuser()) WITH CHECK (is_superuser());

-- 8. doctor_schedules
CREATE POLICY schedules_select ON doctor_schedules FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY schedules_write ON doctor_schedules FOR ALL
  USING (has_module_permission('appointment', 'update') OR is_superuser())
  WITH CHECK (has_module_permission('appointment', 'create') OR is_superuser());

-- 9. appointments (Strict patient privacy)
-- Doctors see ONLY booked patients on their schedule; Patients see ONLY their own;
-- Admin & Patient discover empty slots exclusively through get_available_doctor_slots() RPC.
CREATE POLICY appointments_select ON appointments
  FOR SELECT USING (
    is_superuser()
    OR (get_my_role() = 'doctor' AND doctor_id IN (SELECT id FROM doctors_detail WHERE user_id = get_my_profile_id()))
    OR (get_my_role() = 'patient' AND patient_id IN (SELECT id FROM patients_detail WHERE user_id = get_my_profile_id()))
    OR (get_my_role() = 'admin' AND created_by = get_my_profile_id())
  );

CREATE POLICY appointments_update ON appointments
  FOR UPDATE USING (
    is_superuser()
    OR (get_my_role() = 'doctor' AND doctor_id IN (SELECT id FROM doctors_detail WHERE user_id = get_my_profile_id()))
    OR has_module_permission('appointment', 'update')
  );

-- 10. transactions & children & cashflow_ledger
CREATE POLICY transactions_select ON transactions
  FOR SELECT USING (
    is_superuser()
    OR get_my_role() = 'admin'
    OR (get_my_role() = 'doctor' AND doctor_id IN (SELECT id FROM doctors_detail WHERE user_id = get_my_profile_id()))
    OR (get_my_role() = 'patient' AND patient_id IN (SELECT id FROM patients_detail WHERE user_id = get_my_profile_id()))
  );

CREATE POLICY tx_items_select ON transaction_items
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM transactions t WHERE t.id = transaction_items.transaction_id)
  );

CREATE POLICY tx_bhp_select ON transaction_bhp_usages
  FOR SELECT USING (
    is_superuser() OR get_my_role() IN ('admin', 'doctor')
  );

CREATE POLICY tx_fees_select ON transaction_additional_fees
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM transactions t WHERE t.id = transaction_additional_fees.transaction_id)
  );

CREATE POLICY cashflow_select ON cashflow_ledger
  FOR SELECT USING (
    is_superuser() OR get_my_role() = 'admin'
  );

-- 11. audit_logs (Superuser read-only; no insert/update/delete from client)
CREATE POLICY audit_logs_select_superuser ON audit_logs
  FOR SELECT USING (is_superuser());
