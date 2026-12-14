-- Membership is explicit and separate from existing account roles. No users
-- are enrolled by this migration. Files-owned documents are never referenced.
CREATE TABLE IF NOT EXISTS household_memberships (
 user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 generation text NOT NULL UNIQUE CHECK(length(generation) = 64),
 enrolled_at timestamptz NOT NULL DEFAULT now()
);

-- Disabling an account ends the current membership. Re-enabling an account
-- does not re-enroll it. A subsequent explicit enrollment gets a new generation.
CREATE FUNCTION retire_disabled_household_member() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.disabled_at IS NOT NULL THEN
  DELETE FROM household_memberships WHERE user_id = NEW.id;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER household_member_account_disabled
AFTER UPDATE OF disabled_at ON users
FOR EACH ROW
WHEN (OLD.disabled_at IS DISTINCT FROM NEW.disabled_at)
EXECUTE FUNCTION retire_disabled_household_member();
