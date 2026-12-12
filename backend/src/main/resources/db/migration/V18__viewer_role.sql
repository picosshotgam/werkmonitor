-- The whole dashboard now needs a login. A ward display that only shows alarms gets its own
-- account with the VIEWER role: it can see everything but change nothing (least privilege).
ALTER TABLE app_users DROP CONSTRAINT app_users_role_check;
ALTER TABLE app_users
    ADD CONSTRAINT app_users_role_check CHECK (role IN ('VIEWER', 'NURSE', 'TECHNICIAN', 'ADMIN'));

-- Demo ward display account (test value; password in docs/security/README.md).
INSERT INTO app_users (username, display_name, role, password_hash) VALUES
    ('display', 'Ward display (demo)', 'VIEWER', '{argon2}$argon2id$v=19$m=19456,t=2,p=1$wGaY2x9SalxMrCuS2sZFCw$gNucxrbo9DbHsMc5mt2C7gPzMiS80qY5dzzNQIbhlvM');
