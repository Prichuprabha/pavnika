-- Step 55: offers can be a % or a fixed AED amount, with a max-discount limit.
-- Run this in the Supabase SQL editor BEFORE uploading step55.
ALTER TABLE promo_codes ALTER COLUMN discount_percent TYPE numeric;
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS max_discount numeric;
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS discount_type text NOT NULL DEFAULT 'percent';

ALTER TABLE cart_offers ALTER COLUMN discount_percent TYPE numeric;
ALTER TABLE cart_offers ADD COLUMN IF NOT EXISTS max_discount numeric;
ALTER TABLE cart_offers ADD COLUMN IF NOT EXISTS discount_type text NOT NULL DEFAULT 'percent';
