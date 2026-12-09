-- One-time activation links replace temporary passwords set by the administrator.
-- When an administrator creates an account or resets a password, the app makes a random code
-- (256 bits) and gives the administrator a link once. The person opens it and chooses their own
-- password, so nobody else ever knows it. Only a SHA-256 hash of the code is stored, so a copy of
-- the database contains no working links. The code works once and expires
-- (OWASP Forgot Password Cheat Sheet; see docs/sources.md).
ALTER TABLE app_users
    ADD COLUMN activation_code_hash CHAR(64),
    ADD COLUMN activation_expires_at TIMESTAMPTZ;

CREATE UNIQUE INDEX app_users_activation_code_hash ON app_users (activation_code_hash)
    WHERE activation_code_hash IS NOT NULL;
