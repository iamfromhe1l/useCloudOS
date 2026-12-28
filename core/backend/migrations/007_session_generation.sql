-- Volatile default assigns a distinct generation to each existing and new row.
-- This is a server-side correlation value, never a login credential.
ALTER TABLE sessions ADD COLUMN generation uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
