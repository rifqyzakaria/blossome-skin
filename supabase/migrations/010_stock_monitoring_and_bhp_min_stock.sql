-- =============================================================================
-- Migration 010: Product & BHP Stock Monitoring + Stock Movement Ledger
-- =============================================================================

-- 1. Add min_stock threshold to bhp_items
ALTER TABLE public.bhp_items
  ADD COLUMN IF NOT EXISTS min_stock NUMERIC(15,2) NOT NULL DEFAULT 10 CHECK (min_stock >= 0);

-- 2. Stock movements ledger table
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_type TEXT NOT NULL CHECK (item_type IN ('product', 'bhp')),
  item_id UUID NOT NULL,
  item_code TEXT NOT NULL,
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'pcs',
  movement_type TEXT NOT NULL CHECK (movement_type IN ('in', 'out', 'opname')),
  qty_change NUMERIC(15,2) NOT NULL,
  stock_before NUMERIC(15,2) NOT NULL CHECK (stock_before >= 0),
  stock_after NUMERIC(15,2) NOT NULL CHECK (stock_after >= 0),
  notes TEXT NOT NULL DEFAULT '',
  actor_id UUID REFERENCES public.users_profile(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT 'Sistem',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at
  ON public.stock_movements (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_movements_item
  ON public.stock_movements (item_type, item_id, created_at DESC);

-- 3. RLS policies
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stock_movements_read_staff ON public.stock_movements;
CREATE POLICY stock_movements_read_staff ON public.stock_movements
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.users_profile up
      WHERE up.auth_user_id = auth.uid()
        AND up.is_active = TRUE
        AND up.role IN ('superuser', 'admin', 'doctor', 'nurse')
    )
  );

DROP POLICY IF EXISTS stock_movements_insert_staff ON public.stock_movements;
CREATE POLICY stock_movements_insert_staff ON public.stock_movements
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users_profile up
      WHERE up.auth_user_id = auth.uid()
        AND up.is_active = TRUE
        AND up.role IN ('superuser', 'admin', 'nurse')
    )
  );

-- 4. Enable Realtime safely
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'stock_movements'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.stock_movements;
    END IF;
  END IF;
END $$;

-- 5. Atomic Stock Adjustment RPC
CREATE OR REPLACE FUNCTION public.adjust_inventory_stock(
  p_item_type TEXT,
  p_item_id UUID,
  p_movement_type TEXT,
  p_qty NUMERIC,
  p_notes TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile RECORD;
  v_prod RECORD;
  v_bhp RECORD;
  v_code TEXT;
  v_name TEXT;
  v_unit TEXT;
  v_before NUMERIC(15,2);
  v_after NUMERIC(15,2);
  v_change NUMERIC(15,2);
  v_movement public.stock_movements;
BEGIN
  SELECT id, full_name, role
  INTO v_profile
  FROM public.users_profile
  WHERE auth_user_id = auth.uid()
    AND is_active = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi pengguna tidak valid.';
  END IF;

  IF p_item_type NOT IN ('product', 'bhp') THEN
    RAISE EXCEPTION 'Tipe item tidak valid.';
  END IF;

  IF p_movement_type NOT IN ('in', 'out', 'opname') THEN
    RAISE EXCEPTION 'Jenis mutasi stok tidak valid.';
  END IF;

  IF p_qty IS NULL OR p_qty < 0 OR (p_movement_type IN ('in', 'out') AND p_qty <= 0) THEN
    RAISE EXCEPTION 'Jumlah stok tidak valid.';
  END IF;

  IF NOT (
    v_profile.role IN ('superuser', 'admin')
    OR (v_profile.role = 'nurse' AND p_item_type = 'bhp')
  ) THEN
    RAISE EXCEPTION 'Anda tidak memiliki izin mengubah stok item ini.';
  END IF;

  IF p_item_type = 'product' THEN
    SELECT id, sku, name, unit, stock_qty
    INTO v_prod
    FROM public.products
    WHERE id = p_item_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produk tidak ditemukan.';
    END IF;

    v_before := v_prod.stock_qty;
    v_after := CASE p_movement_type
      WHEN 'in' THEN ROUND(v_before + p_qty, 2)
      WHEN 'out' THEN ROUND(v_before - p_qty, 2)
      ELSE ROUND(p_qty, 2)
    END;

    IF v_after < 0 THEN
      RAISE EXCEPTION 'Stok produk tidak mencukupi (tersedia % %).', v_before, v_prod.unit;
    END IF;

    UPDATE public.products
    SET stock_qty = v_after
    WHERE id = p_item_id;

    v_code := v_prod.sku;
    v_name := v_prod.name;
    v_unit := v_prod.unit;
  ELSE
    SELECT id, code, name, unit, stock_qty
    INTO v_bhp
    FROM public.bhp_items
    WHERE id = p_item_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item BHP tidak ditemukan.';
    END IF;

    v_before := v_bhp.stock_qty;
    v_after := CASE p_movement_type
      WHEN 'in' THEN ROUND(v_before + p_qty, 2)
      WHEN 'out' THEN ROUND(v_before - p_qty, 2)
      ELSE ROUND(p_qty, 2)
    END;

    IF v_after < 0 THEN
      RAISE EXCEPTION 'Stok BHP tidak mencukupi (tersedia % %).', v_before, v_bhp.unit;
    END IF;

    UPDATE public.bhp_items
    SET stock_qty = v_after
    WHERE id = p_item_id;

    v_code := v_bhp.code;
    v_name := v_bhp.name;
    v_unit := v_bhp.unit;
  END IF;

  v_change := ROUND(v_after - v_before, 2);

  INSERT INTO public.stock_movements (
    item_type,
    item_id,
    item_code,
    item_name,
    unit,
    movement_type,
    qty_change,
    stock_before,
    stock_after,
    notes,
    actor_id,
    actor_name
  ) VALUES (
    p_item_type,
    p_item_id,
    v_code,
    v_name,
    v_unit,
    p_movement_type,
    v_change,
    v_before,
    v_after,
    COALESCE(TRIM(p_notes), ''),
    v_profile.id,
    v_profile.full_name
  )
  RETURNING * INTO v_movement;

  RETURN jsonb_build_object(
    'stock_before', v_before,
    'stock_after', v_after,
    'movement', to_jsonb(v_movement)
  );
END;
$$;

-- 6. Automatic outflow logging triggers on billing inserts
CREATE OR REPLACE FUNCTION public.log_product_stock_movement_on_sale()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prod RECORD;
  v_inv TEXT;
  v_actor RECORD;
BEGIN
  IF NEW.item_type <> 'product' THEN
    RETURN NEW;
  END IF;

  SELECT sku, name, unit, stock_qty INTO v_prod
  FROM public.products
  WHERE id = NEW.reference_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT invoice_number INTO v_inv
  FROM public.transactions
  WHERE id = NEW.transaction_id;

  SELECT id, full_name INTO v_actor
  FROM public.users_profile
  WHERE auth_user_id = auth.uid()
  LIMIT 1;

  INSERT INTO public.stock_movements (
    item_type,
    item_id,
    item_code,
    item_name,
    unit,
    movement_type,
    qty_change,
    stock_before,
    stock_after,
    notes,
    actor_id,
    actor_name
  ) VALUES (
    'product',
    NEW.reference_id,
    v_prod.sku,
    COALESCE(NEW.item_name_snapshot, v_prod.name),
    v_prod.unit,
    'out',
    -NEW.qty,
    ROUND(v_prod.stock_qty + NEW.qty, 2),
    v_prod.stock_qty,
    'Transaksi ' || COALESCE(v_inv, NEW.transaction_id::TEXT),
    v_actor.id,
    COALESCE(v_actor.full_name, 'Sistem')
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_product_stock_movement ON public.transaction_items;
CREATE TRIGGER trg_log_product_stock_movement
  AFTER INSERT ON public.transaction_items
  FOR EACH ROW
  EXECUTE FUNCTION public.log_product_stock_movement_on_sale();

CREATE OR REPLACE FUNCTION public.log_bhp_stock_movement_on_usage()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bhp RECORD;
  v_inv TEXT;
  v_actor RECORD;
BEGIN
  SELECT code, name, unit, stock_qty INTO v_bhp
  FROM public.bhp_items
  WHERE id = NEW.bhp_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT invoice_number INTO v_inv
  FROM public.transactions
  WHERE id = NEW.transaction_id;

  SELECT id, full_name INTO v_actor
  FROM public.users_profile
  WHERE auth_user_id = auth.uid()
  LIMIT 1;

  INSERT INTO public.stock_movements (
    item_type,
    item_id,
    item_code,
    item_name,
    unit,
    movement_type,
    qty_change,
    stock_before,
    stock_after,
    notes,
    actor_id,
    actor_name
  ) VALUES (
    'bhp',
    NEW.bhp_id,
    v_bhp.code,
    COALESCE(NEW.bhp_name_snapshot, v_bhp.name),
    v_bhp.unit,
    'out',
    -NEW.qty_used,
    ROUND(v_bhp.stock_qty + NEW.qty_used, 2),
    v_bhp.stock_qty,
    'Transaksi ' || COALESCE(v_inv, NEW.transaction_id::TEXT),
    v_actor.id,
    COALESCE(v_actor.full_name, 'Sistem')
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_bhp_stock_movement ON public.transaction_bhp_usages;
CREATE TRIGGER trg_log_bhp_stock_movement
  AFTER INSERT ON public.transaction_bhp_usages
  FOR EACH ROW
  EXECUTE FUNCTION public.log_bhp_stock_movement_on_usage();

-- 7. Grants & PostgREST schema reload
GRANT SELECT, INSERT ON public.stock_movements TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_stock(TEXT, UUID, TEXT, NUMERIC, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
