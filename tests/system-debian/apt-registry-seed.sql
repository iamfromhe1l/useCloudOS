-- Run only in the existing disposable APT fixture after Core A starts.
BEGIN;
DO $guard$
BEGIN
    IF current_database() <> 'usecloudfixture'
       OR EXISTS (SELECT 1 FROM installed_apps)
       OR EXISTS (SELECT 1 FROM app_versions)
       OR EXISTS (SELECT 1 FROM app_permissions) THEN
        RAISE EXCEPTION 'Expected an empty disposable usecloudfixture registry';
    END IF;
END;
$guard$;

INSERT INTO installed_apps (id, record)
SELECT id, record
FROM jsonb_to_recordset(:'registry_fixture'::jsonb->'installed_apps')
    AS fixture(id text, record jsonb);

INSERT INTO app_versions (app_id, version, digest, trust, publisher_key, content_digest)
SELECT app_id, version, digest, trust, publisher_key, content_digest
FROM jsonb_to_recordset(:'registry_fixture'::jsonb->'app_versions')
    AS fixture(app_id text, version text, digest text, trust text, publisher_key text, content_digest text);

INSERT INTO app_permissions (app_id, permission, granted)
SELECT app_id, permission, granted
FROM jsonb_to_recordset(:'registry_fixture'::jsonb->'app_permissions')
    AS fixture(app_id text, permission text, granted boolean);
COMMIT;
