-- Blossomé Clinic Management System (BC-CMS v2.0)
-- Migration 007: User Mandatory Address & Dynamic Treatment Categories

ALTER TABLE users_profile
  ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS treatment_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sub_categories TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO treatment_categories (name, description, sub_categories, is_active)
VALUES
  ('Facial', 'Perawatan kebersihan dan hidrasi kulit wajah medis', '{}', TRUE),
  ('Microdermabrasi', 'Eksfoliasi mekanis kristal/diamond untuk tekstur kulit', '{}', TRUE),
  ('Peeling', 'Eksfoliasi kimiawi terkontrol sesuai indikasi kulit', '{}', TRUE),
  ('Microneedle', 'Induksi kolagen dan regenerasi epidermis', '{}', TRUE),
  ('Injection', 'Tindakan injeksi estetika oleh dokter tersertifikasi', ARRAY['Keloid','Acne','Botox','PDRN DNA Salmon','PN DNA Salmon','Skin Booster'], TRUE),
  ('Celluma', 'Terapi fotomodulasi LED spektrum medis', '{}', TRUE),
  ('Electro Cauter', 'Tindakan kauterisasi presisi untuk lesi jinak kulit', '{}', TRUE),
  ('Suntik / Infus Vitamin', 'Terapi mikronutrisi intravena dan brightening booster', '{}', TRUE)
ON CONFLICT (name) DO NOTHING;
