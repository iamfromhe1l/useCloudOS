-- One immutable release tuple per exact version, including SemVer build metadata.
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

-- Revision zero is the original approval. Each successor consumes exactly
-- one revision, whether it extends the deadline or terminates the series.
CREATE TABLE release_pin_decisions (
 app_id text COLLATE "C" NOT NULL,
 version text COLLATE "C" NOT NULL,
 revision bigint NOT NULL CHECK (revision > 0),
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz CHECK (isfinite(expires_at) AND expires_at > decided_at),
 PRIMARY KEY(app_id, version, revision),
 FOREIGN KEY(app_id, version) REFERENCES trusted_release_pins(app_id, version)
);

-- A null successor deadline is a permanent revoke. Never fall back to an
-- older approval after expiry, clock rollback or an inconsistent later insert.
CREATE VIEW release_pin_heads AS
 SELECT p.app_id,p.version,p.archive_sha256,p.content_sha256,p.signer_key_id,
        coalesce(d.revision,0) AS revision, coalesce(d.expires_at,p.expires_at) AS expires_at
 FROM trusted_release_pins p
 LEFT JOIN LATERAL (
   SELECT revision,expires_at,decided_at FROM release_pin_decisions
   WHERE app_id=p.app_id AND version=p.version ORDER BY revision DESC LIMIT 1
 ) d ON true
 WHERE p.approved_at<=clock_timestamp() AND (d.revision IS NULL OR d.decided_at<=clock_timestamp())
 AND NOT EXISTS (SELECT FROM release_pin_decisions r
   WHERE r.app_id=p.app_id AND r.version=p.version AND r.expires_at IS NULL);

-- A mistaken UPDATE/DELETE must not silently rebind an approval or undo a revoke.
CREATE FUNCTION reject_release_decision_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'release decisions are append-only';
END;
$$;
CREATE TRIGGER immutable_release_approval BEFORE UPDATE OR DELETE ON trusted_release_pins
 FOR EACH ROW EXECUTE FUNCTION reject_release_decision_change();
CREATE TRIGGER immutable_release_decision BEFORE UPDATE OR DELETE ON release_pin_decisions
 FOR EACH ROW EXECUTE FUNCTION reject_release_decision_change();
