-- Login and roles. Every person gets their own account: no shared logins, so every
-- acknowledgement, reset and maintenance entry names one person (21 CFR Part 11, CASRAI; see
-- docs/sources.md). Roles give each person only the rights their job needs (least privilege, B3S).
--
--   NURSE       sees everything, acknowledges alarms
--   TECHNICIAN  as NURSE, plus resets counters and starts/ends maintenance mode
--   ADMIN       as TECHNICIAN, plus registers equipment
--
-- Passwords are stored only as Argon2id hashes with the OWASP minimum settings
-- (19 MiB memory, 2 iterations, parallelism 1). The "{argon2}" prefix names the algorithm, so
-- stronger settings can be introduced later without breaking old hashes.

CREATE TABLE app_users (
    username VARCHAR(60) PRIMARY KEY,
    display_name VARCHAR(120) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('NURSE', 'TECHNICIAN', 'ADMIN')),
    password_hash VARCHAR(255) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    -- Lockout after repeated wrong passwords (OWASP Authentication Cheat Sheet).
    failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    locked_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Demo accounts. Their passwords are test values, listed in docs/security/README.md;
-- a real installation removes these accounts and creates one per person.
INSERT INTO app_users (username, display_name, role, password_hash) VALUES
    ('nurse', 'Demo nurse', 'NURSE', '{argon2}$argon2id$v=19$m=19456,t=2,p=1$z+U2egQSTc3lvZqQn7KXLA$A3Y0UVTeXiSzdAJOBifmsx6lyNV2bQYSANZngkt5Y0A'),
    ('technician', 'Demo technician', 'TECHNICIAN', '{argon2}$argon2id$v=19$m=19456,t=2,p=1$BzVYRFyJyJHQZQn43BhMDw$VQPBWlzB0asBmfHm9Hwl1pqktcE9HxXxUUNRAQmxe7M'),
    ('admin', 'Demo administrator', 'ADMIN', '{argon2}$argon2id$v=19$m=19456,t=2,p=1$GlG7va/XCDxC1xTpgHV+bA$pWSC88amQDzF+XlqR4mNQ728uXmh3DIq8SAW1Tti2MY');

-- Security and maintenance audit trail: logins, failed logins, lockouts, logouts and
-- maintenance mode. Like incident_events, it can only be added to.
CREATE TABLE audit_log (
    id UUID PRIMARY KEY,
    occurred_at TIMESTAMPTZ NOT NULL,
    actor VARCHAR(100) NOT NULL,
    action VARCHAR(40) NOT NULL,
    machine_id VARCHAR(100) REFERENCES equipment (machine_id),
    details VARCHAR(500)
);

CREATE INDEX audit_log_occurred_at_idx ON audit_log (occurred_at DESC);
CREATE INDEX audit_log_machine_idx ON audit_log (machine_id, occurred_at DESC);

CREATE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'audit_log is an append-only audit trail; % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_no_update_or_delete
    BEFORE UPDATE OR DELETE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

CREATE TRIGGER audit_log_no_truncate
    BEFORE TRUNCATE ON audit_log
    FOR EACH STATEMENT EXECUTE FUNCTION audit_log_append_only();
