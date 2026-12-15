-- One statement observes all three tables at the same PostgreSQL snapshot.
SELECT jsonb_build_object(
    'installed_apps', (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY id), '[]'::jsonb)
        FROM (SELECT id, record FROM installed_apps) AS a),
    'app_versions', (SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY app_id, version), '[]'::jsonb)
        FROM (SELECT app_id, version, digest, trust, publisher_key, content_digest FROM app_versions) AS v),
    'app_permissions', (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY app_id, permission), '[]'::jsonb)
        FROM (SELECT app_id, permission, granted FROM app_permissions) AS p)
);
