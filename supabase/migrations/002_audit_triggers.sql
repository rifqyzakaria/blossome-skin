-- Blossomé Clinic Management System (BC-CMS v2.0)
-- Migration 002: Immutable Database-Level Audit Trail Triggers

CREATE OR REPLACE FUNCTION fn_audit_log_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID;
  v_record_id UUID;
BEGIN
  -- Resolve users_profile.id from auth.uid() if present
  SELECT id INTO v_actor
  FROM users_profile
  WHERE auth_user_id = auth.uid()
  LIMIT 1;

  IF TG_OP = 'DELETE' THEN
    v_record_id := OLD.id;
    INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, performed_by)
    VALUES (TG_TABLE_NAME, v_record_id, 'DELETE', to_jsonb(OLD), NULL, v_actor);
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    v_record_id := NEW.id;
    INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, performed_by)
    VALUES (TG_TABLE_NAME, v_record_id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), v_actor);
    RETURN NEW;
  ELSE
    v_record_id := NEW.id;
    INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, performed_by)
    VALUES (TG_TABLE_NAME, v_record_id, 'INSERT', NULL, to_jsonb(NEW), v_actor);
    RETURN NEW;
  END IF;
END;
$$;

CREATE TRIGGER trg_audit_transactions
  AFTER INSERT OR UPDATE OR DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION fn_audit_log_trigger();

CREATE TRIGGER trg_audit_appointments
  AFTER INSERT OR UPDATE OR DELETE ON appointments
  FOR EACH ROW EXECUTE FUNCTION fn_audit_log_trigger();

CREATE TRIGGER trg_audit_doctor_schedules
  AFTER INSERT OR UPDATE OR DELETE ON doctor_schedules
  FOR EACH ROW EXECUTE FUNCTION fn_audit_log_trigger();

-- ISO/IEC 27001 Immutability Guard: audit_logs cannot be updated or deleted
CREATE OR REPLACE FUNCTION fn_prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are immutable and cannot be modified or deleted.';
END;
$$;

CREATE TRIGGER trg_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION fn_prevent_audit_log_mutation();
