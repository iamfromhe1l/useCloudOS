-- One reservation per submitted request. A missing registration is inconclusive.
CREATE TABLE install_attempts (
 attempt uuid PRIMARY KEY,
 actor text NOT NULL,
 subject text NOT NULL,
 app_id text NOT NULL,
 digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
 result text NOT NULL DEFAULT 'unknown' CHECK (result IN ('unknown','registered','rejected'))
);
