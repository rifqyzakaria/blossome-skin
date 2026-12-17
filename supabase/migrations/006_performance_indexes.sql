-- Blossomé Clinic Management System (BC-CMS v2.0)
-- Migration 006: Production Query Performance Indexes

CREATE INDEX IF NOT EXISTS idx_doctor_schedules_doctor_date
  ON doctor_schedules (doctor_id, practice_date);

CREATE INDEX IF NOT EXISTS idx_appointments_doctor_date
  ON appointments (doctor_id, appointment_date DESC);

CREATE INDEX IF NOT EXISTS idx_appointments_patient_date
  ON appointments (patient_id, appointment_date DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_patient_datetime
  ON transactions (patient_id, transaction_datetime DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_doctor_datetime
  ON transactions (doctor_id, transaction_datetime DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_datetime
  ON transactions (transaction_datetime DESC);

CREATE INDEX IF NOT EXISTS idx_transaction_items_tx_id
  ON transaction_items (transaction_id);

CREATE INDEX IF NOT EXISTS idx_transaction_bhp_usages_tx_id
  ON transaction_bhp_usages (transaction_id);

CREATE INDEX IF NOT EXISTS idx_transaction_additional_fees_tx_id
  ON transaction_additional_fees (transaction_id);

CREATE INDEX IF NOT EXISTS idx_cashflow_ledger_datetime
  ON cashflow_ledger (entry_datetime DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_performed_at
  ON audit_logs (performed_at DESC);
