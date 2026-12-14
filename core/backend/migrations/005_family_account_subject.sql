-- A family subject identifies an account incarnation, not its name or
-- reusable platform ID. Existing accounts receive their own subject without
-- enrolling. Ordinary enrollment/retirement never changes this value.
ALTER TABLE users ADD COLUMN family_subject uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
