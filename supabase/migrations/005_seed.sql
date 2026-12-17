-- Blossomé Clinic Management System (BC-CMS v2.0)
-- Migration 005: Initial Master Data & RBAC Seed

-- 1. RBAC Permissions Matrix
INSERT INTO rbac_permissions (role, module_key, can_create, can_read, can_update, can_delete) VALUES
  -- Superuser (full access)
  ('superuser', 'dashboard', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'appointment', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'transaction', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'doctors', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'admins', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'patients', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'treatments', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'products', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'bhp', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'settings', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'rbac', TRUE, TRUE, TRUE, TRUE),
  ('superuser', 'additional_fees', TRUE, TRUE, TRUE, TRUE),
  -- Admin Management
  ('admin', 'dashboard', FALSE, TRUE, FALSE, FALSE),
  ('admin', 'appointment', TRUE, TRUE, TRUE, FALSE),
  ('admin', 'transaction', TRUE, TRUE, TRUE, FALSE),
  ('admin', 'doctors', TRUE, TRUE, TRUE, FALSE),
  ('admin', 'admins', FALSE, TRUE, FALSE, FALSE),
  ('admin', 'patients', TRUE, TRUE, TRUE, FALSE),
  ('admin', 'treatments', TRUE, TRUE, TRUE, FALSE),
  ('admin', 'products', TRUE, TRUE, TRUE, FALSE),
  ('admin', 'bhp', TRUE, TRUE, TRUE, FALSE),
  ('admin', 'settings', FALSE, TRUE, TRUE, FALSE),
  ('admin', 'rbac', FALSE, FALSE, FALSE, FALSE),
  ('admin', 'additional_fees', FALSE, TRUE, FALSE, FALSE),
  -- Dokter
  ('doctor', 'dashboard', FALSE, TRUE, FALSE, FALSE),
  ('doctor', 'appointment', FALSE, TRUE, TRUE, FALSE),
  ('doctor', 'transaction', TRUE, TRUE, FALSE, FALSE),
  ('doctor', 'doctors', FALSE, TRUE, FALSE, FALSE),
  ('doctor', 'admins', FALSE, FALSE, FALSE, FALSE),
  ('doctor', 'patients', FALSE, TRUE, TRUE, FALSE),
  ('doctor', 'treatments', FALSE, TRUE, FALSE, FALSE),
  ('doctor', 'products', FALSE, TRUE, FALSE, FALSE),
  ('doctor', 'bhp', FALSE, TRUE, FALSE, FALSE),
  ('doctor', 'settings', FALSE, TRUE, TRUE, FALSE),
  ('doctor', 'rbac', FALSE, FALSE, FALSE, FALSE),
  ('doctor', 'additional_fees', FALSE, TRUE, FALSE, FALSE),
  -- User (Pasien)
  ('patient', 'dashboard', FALSE, TRUE, FALSE, FALSE),
  ('patient', 'appointment', TRUE, TRUE, FALSE, FALSE),
  ('patient', 'transaction', FALSE, TRUE, FALSE, FALSE),
  ('patient', 'doctors', FALSE, TRUE, FALSE, FALSE),
  ('patient', 'admins', FALSE, FALSE, FALSE, FALSE),
  ('patient', 'patients', FALSE, TRUE, TRUE, FALSE),
  ('patient', 'treatments', FALSE, TRUE, FALSE, FALSE),
  ('patient', 'products', FALSE, FALSE, FALSE, FALSE),
  ('patient', 'bhp', FALSE, FALSE, FALSE, FALSE),
  ('patient', 'settings', FALSE, TRUE, TRUE, FALSE),
  ('patient', 'rbac', FALSE, FALSE, FALSE, FALSE),
  ('patient', 'additional_fees', FALSE, FALSE, FALSE, FALSE)
ON CONFLICT (role, module_key) DO NOTHING;

-- 2. Treatments (8 Mandatory Categories + 6 Injection Sub-Categories)
INSERT INTO treatments (code, name, category, sub_category, duration_minutes, base_price, description) VALUES
  ('TRT-FAC-01', 'Signature Botanical Facial', 'Facial', NULL, 60, 450000, 'Deep pore cleansing dengan serum botani organik dan pijat limfatik wajah.'),
  ('TRT-MIC-01', 'Diamond Microdermabrasi', 'Microdermabrasi', NULL, 45, 550000, 'Eksfoliasi mekanik kristal halus untuk regenerasi stratum korneum.'),
  ('TRT-PEL-01', 'Silk Glow Chemical Peeling', 'Peeling', NULL, 30, 480000, 'Eksfoliasi terkontrol AHA/PHA lembut untuk mencerahkan hiperpigmentasi.'),
  ('TRT-MND-01', 'Collagen Induction Microneedle', 'Microneedle', NULL, 60, 1250000, 'Stimulasi kolagen terukur untuk memperbaiki tekstur dan bekas jerawat.'),
  ('TRT-INJ-01', 'Injeksi Intralesi Keloid', 'Injection', 'Keloid', 30, 650000, 'Terapi injeksi kortikosteroid terukur untuk meratakan jaringan parut keloid.'),
  ('TRT-INJ-02', 'Targeted Acne Injection', 'Injection', 'Acne', 20, 350000, 'Injeksi anti-inflamasi lokal untuk jerawat nodul kistik aktif.'),
  ('TRT-INJ-03', 'Botox Dynamic Contouring', 'Injection', 'Botox', 45, 2800000, 'Relaksasi otot ekspresi halus untuk area dahi, glabella, dan crow feet.'),
  ('TRT-INJ-04', 'PDRN DNA Salmon Rejuvenation', 'Injection', 'PDRN DNA Salmon', 45, 3200000, 'Regenerasi seluler kulit berbasis polinukleotida DNA Salmon.'),
  ('TRT-INJ-05', 'PN DNA Salmon Intensive Repair', 'Injection', 'PN DNA Salmon', 45, 3900000, 'Formulasi polinukleotida konsentrasi tinggi untuk elastisitas dermis.'),
  ('TRT-INJ-06', 'Hyaluronic Skin Booster', 'Injection', 'Skin Booster', 45, 2600000, 'Hidrasi mendalam intradermal untuk kilau kulit sehat alami.'),
  ('TRT-CEL-01', 'Celluma LED Phototherapy', 'Celluma', NULL, 30, 320000, 'Terapi cahaya spektrum ganda untuk menenangkan inflamasi dan mempercepat pemulihan.'),
  ('TRT-ELC-01', 'Precision Electro Cauter', 'Electro Cauter', NULL, 30, 500000, 'Pengangkatan milia, skin tag, dan keratosis seboroik secara presisi.'),
  ('TRT-VIT-01', 'Infus Vitamin C + Glutathione Glow', 'Suntik / Infus Vitamin', NULL, 45, 850000, 'Infus antioksidan intravena untuk imunitas dan kecerahan kulit.')
ON CONFLICT (code) DO NOTHING;

-- 3. Product Categories & Products
INSERT INTO product_categories (name, description) VALUES
  ('Oral', 'Suplemen dan obat minum dermatologi'),
  ('Cream', 'Krim pagi, malam, dan terapi topikal'),
  ('Serum', 'Konsentrat aktif perawatan intensif'),
  ('Facewash', 'Pembersih wajah pH seimbang'),
  ('Toner', 'Penyeimbang hidrasi dan persiapan kulit'),
  ('Product Racikan', 'Formulasi khusus racikan dokter klinik')
ON CONFLICT (name) DO NOTHING;

INSERT INTO products (sku, category_id, name, unit, sell_price, stock_qty, min_stock, formula_notes)
SELECT 'PRD-CRM-01', id, 'Alabaster Barrier Night Cream', 'pot', 325000, 28, 8, 'Ceramide NP + Niacinamide 4% + Squalane'
FROM product_categories WHERE name = 'Cream'
ON CONFLICT (sku) DO NOTHING;

INSERT INTO products (sku, category_id, name, unit, sell_price, stock_qty, min_stock, formula_notes)
SELECT 'PRD-SRM-01', id, 'Botanical C-Ferulic Serum 15ml', 'botol', 440000, 18, 5, 'L-Ascorbic Acid 12% + Ferulic + Tocopherol'
FROM product_categories WHERE name = 'Serum'
ON CONFLICT (sku) DO NOTHING;

INSERT INTO products (sku, category_id, name, unit, sell_price, stock_qty, min_stock, formula_notes)
SELECT 'PRD-FW-01', id, 'Gentle Amino Facial Wash 100ml', 'botol', 185000, 35, 10, 'Amino Acid surfactant pH 5.5 bebas SLS'
FROM product_categories WHERE name = 'Facewash'
ON CONFLICT (sku) DO NOTHING;

INSERT INTO products (sku, category_id, name, unit, sell_price, stock_qty, min_stock, formula_notes)
SELECT 'PRD-TNR-01', id, 'Soothing Centella Mist Toner', 'botol', 210000, 24, 6, 'Centella Asiatica + Panthenol 2%'
FROM product_categories WHERE name = 'Toner'
ON CONFLICT (sku) DO NOTHING;

INSERT INTO products (sku, category_id, name, unit, sell_price, stock_qty, min_stock, formula_notes)
SELECT 'PRD-ORL-01', id, 'Astaxanthin Skin Defense 30s', 'box', 490000, 14, 5, 'Astaxanthin 4mg + Vitamin E alami'
FROM product_categories WHERE name = 'Oral'
ON CONFLICT (sku) DO NOTHING;

INSERT INTO products (sku, category_id, name, unit, sell_price, stock_qty, min_stock, formula_notes)
SELECT 'PRD-RCK-01', id, 'Racikan Brightening Melasma Gel', 'tube', 275000, 12, 4, 'Formulasi dokter khusus pasien konsultasi'
FROM product_categories WHERE name = 'Product Racikan'
ON CONFLICT (sku) DO NOTHING;

-- 4. Master BHP Items
INSERT INTO bhp_items (code, name, unit, unit_cost, stock_qty) VALUES
  ('BHP-001', 'Kapas Steril Medis', 'pcs', 450, 1200),
  ('BHP-002', 'Sabun Cuci Muka Klinis', 'gram', 1800, 1500),
  ('BHP-003', 'Gel Ultrasound Konduktif', 'ml', 650, 2500),
  ('BHP-004', 'Sheet Mask Soothing Pasca Tindakan', 'lembar', 18500, 160),
  ('BHP-005', 'Alkohol Swab 70%', 'pcs', 350, 2000),
  ('BHP-006', 'Jarum Mikro 30G / 32G', 'pcs', 6500, 400)
ON CONFLICT (code) DO NOTHING;

-- 5. Additional Fee Types (Superuser Managed)
INSERT INTO additional_fee_types (name, default_amount) VALUES
  ('Transportasi', 50000),
  ('Home Care Visit', 150000)
ON CONFLICT (name) DO NOTHING;
