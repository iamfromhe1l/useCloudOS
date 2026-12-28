-- One immutable approval per exact version, including SemVer build metadata.
-- Account incarnations are audit evidence, independent of account deletion.
CREATE TABLE trusted_release_pins (
 app_id text COLLATE "C" NOT NULL CHECK (length(app_id) <= 63 AND app_id ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
 version text COLLATE "C" NOT NULL CHECK (length(version) BETWEEN 1 AND 128 AND version ~ '^[0-9]+[.][0-9]+[.][0-9]+([-+][A-Za-z0-9.+-]+)?$'),
 archive_sha256 text COLLATE "C" NOT NULL CHECK (archive_sha256 ~ '^[0-9a-f]{64}$'),
 content_sha256 text COLLATE "C" NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
 signer_key_id text COLLATE "C" NOT NULL CHECK (signer_key_id ~ '^[0-9a-f]{64}$'),
 approved_by uuid NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL CHECK (isfinite(expires_at) AND expires_at > approved_at),
 PRIMARY KEY(app_id, version)
);

CREATE TABLE release_pin_revocations (
 app_id text COLLATE "C" NOT NULL,
 version text COLLATE "C" NOT NULL,
 revoked_by uuid NOT NULL,
 revoked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(app_id, version),
 FOREIGN KEY(app_id, version) REFERENCES trusted_release_pins(app_id, version)
);

-- A mistaken UPDATE/DELETE must not silently rebind an approval or undo a revoke.
CREATE FUNCTION reject_release_decision_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'release decisions are append-only';
END;
$$;
CREATE TRIGGER immutable_release_approval BEFORE UPDATE OR DELETE ON trusted_release_pins
 FOR EACH ROW EXECUTE FUNCTION reject_release_decision_change();
CREATE TRIGGER immutable_release_revocation BEFORE UPDATE OR DELETE ON release_pin_revocations
 FOR EACH ROW EXECUTE FUNCTION reject_release_decision_change();
