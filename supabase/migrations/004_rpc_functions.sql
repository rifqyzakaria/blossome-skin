-- Blossomé Clinic Management System (BC-CMS v2.0)
-- Migration 004: Atomic PostgreSQL RPC Functions

-- 1. Return ONLY available empty slots for a doctor & date (zero patient leakage)
CREATE OR REPLACE FUNCTION get_available_doctor_slots(
  p_doctor_id UUID,
  p_date DATE
)
RETURNS TABLE (
  schedule_id UUID,
  doctor_id UUID,
  practice_date DATE,
  start_time TIME,
  end_time TIME,
  slot_duration_min INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sched RECORD;
  v_cursor TIME;
  v_slot_end TIME;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  FOR v_sched IN
    SELECT ds.*
    FROM doctor_schedules ds
    WHERE ds.doctor_id = p_doctor_id
      AND ds.practice_date = p_date
      AND ds.status = 'available'
    ORDER BY ds.start_time
  LOOP
    v_cursor := v_sched.start_time;
    WHILE (v_cursor + make_interval(mins => v_sched.slot_duration_min)) <= v_sched.end_time LOOP
      v_slot_end := v_cursor + make_interval(mins => v_sched.slot_duration_min);
      IF NOT EXISTS (
        SELECT 1
        FROM appointments a
        WHERE a.doctor_id = p_doctor_id
          AND a.appointment_date = p_date
          AND a.start_time = v_cursor
          AND a.status NOT IN ('cancelled', 'no_show')
      ) THEN
        schedule_id := v_sched.id;
        doctor_id := v_sched.doctor_id;
        practice_date := v_sched.practice_date;
        start_time := v_cursor;
        end_time := v_slot_end;
        slot_duration_min := v_sched.slot_duration_min;
        RETURN NEXT;
      END IF;
      v_cursor := v_slot_end;
    END LOOP;
  END LOOP;
END;
$$;

-- 2. Atomic Appointment Booking (locks schedule, enforces empty slot, inserts appointment)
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

  -- Lock schedule row to prevent concurrent modification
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

  -- Check double booking under lock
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

  RETURN to_jsonb(v_created);
END;
$$;

-- 3. Atomic Transaction Finalization (Snapshot + Stock & BHP Deduction + Cashflow Ledger)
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
  v_appointment_id UUID;
  v_discount NUMERIC(15,2);
  v_payment_method TEXT;
  v_cash_received NUMERIC(15,2);
  v_payment_ref TEXT;
  v_subtotal NUMERIC(15,2) := 0;
  v_fee_total NUMERIC(15,2) := 0;
  v_bhp_total NUMERIC(15,2) := 0;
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
  v_fee_amt NUMERIC(15,2);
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
  v_appointment_id := NULLIF(p_payload->>'appointment_id', '')::UUID;
  v_discount := ROUND(COALESCE((p_payload->>'discount_amount')::NUMERIC, 0), 2);
  v_payment_method := p_payload->>'payment_method';
  v_cash_received := ROUND(COALESCE((p_payload->>'cash_received')::NUMERIC, 0), 2);
  v_payment_ref := NULLIF(p_payload->>'payment_reference', '');

  IF v_discount < 0 THEN
    RAISE EXCEPTION 'Diskon tidak boleh bernilai negatif';
  END IF;

  IF jsonb_array_length(COALESCE(p_payload->'items', '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'Minimal satu item treatment atau produk wajib dipilih';
  END IF;

  -- Pre-validate & compute subtotal (locking products for stock deduction)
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
    ELSE
      RAISE EXCEPTION 'Tipe item tidak valid';
    END IF;
  END LOOP;

  -- Compute additional fees
  FOR v_fee IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'additional_fees', '[]'::jsonb)) LOOP
    v_fee_amt := ROUND((v_fee->>'amount')::NUMERIC, 2);
    IF v_fee_amt < 0 THEN
      RAISE EXCEPTION 'Biaya tambahan tidak boleh negatif';
    END IF;
    v_fee_total := v_fee_total + v_fee_amt;
  END LOOP;

  -- Compute & lock BHP items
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
    transaction_datetime,
    subtotal,
    discount_amount,
    additional_fee_total,
    grand_total,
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
    NOW(),
    v_subtotal,
    v_discount,
    v_fee_total,
    v_grand_total,
    v_bhp_total,
    v_payment_method,
    'paid',
    v_cash_received,
    v_change,
    v_payment_ref,
    v_actor
  )
  RETURNING * INTO v_tx;

  -- Insert snapshot items & deduct product stock
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
    v_qty := ROUND((v_item->>'qty')::NUMERIC, 2);
    IF v_item->>'item_type' = 'treatment' THEN
      SELECT * INTO v_treat FROM treatments WHERE id = (v_item->>'reference_id')::UUID;
      v_line := ROUND(v_treat.base_price * v_qty, 2);
      INSERT INTO transaction_items (
        transaction_id, item_type, reference_id, item_name_snapshot, qty, unit_price_snapshot, line_total
      ) VALUES (
        v_tx.id, 'treatment', v_treat.id, v_treat.name, v_qty, v_treat.base_price, v_line
      );
    ELSE
      SELECT * INTO v_prod FROM products WHERE id = (v_item->>'reference_id')::UUID;
      v_line := ROUND(v_prod.sell_price * v_qty, 2);
      UPDATE products SET stock_qty = ROUND(stock_qty - v_qty, 2) WHERE id = v_prod.id;
      INSERT INTO transaction_items (
        transaction_id, item_type, reference_id, item_name_snapshot, qty, unit_price_snapshot, line_total
      ) VALUES (
        v_tx.id, 'product', v_prod.id, v_prod.name, v_qty, v_prod.sell_price, v_line
      );
    END IF;
  END LOOP;

  -- Insert BHP usages & deduct BHP stock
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

  -- Insert additional fees
  FOR v_fee IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'additional_fees', '[]'::jsonb)) LOOP
    v_fee_amt := ROUND((v_fee->>'amount')::NUMERIC, 2);
    SELECT * INTO v_fee_row FROM additional_fee_types WHERE id = (v_fee->>'fee_type_id')::UUID;
    INSERT INTO transaction_additional_fees (
      transaction_id, fee_type_id, fee_name_snapshot, amount
    ) VALUES (
      v_tx.id, v_fee_row.id, COALESCE(v_fee_row.name, v_fee->>'fee_name'), v_fee_amt
    );
  END LOOP;

  -- Record Cashflow Inflow & BHP Outflow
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

  -- Mark linked appointment as completed if present
  IF v_appointment_id IS NOT NULL THEN
    UPDATE appointments
    SET status = 'completed'
    WHERE id = v_appointment_id AND status NOT IN ('cancelled', 'no_show');
  END IF;

  RETURN to_jsonb(v_tx);
END;
$$;
