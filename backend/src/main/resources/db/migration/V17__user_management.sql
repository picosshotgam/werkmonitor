-- User management by administrators.
--   must_change_password: set when an administrator creates an account or resets a password.
--     The person must choose their own password at the next login, so the administrator never
--     knows it. Until then the account can do nothing else.
--   last_login_at: shown on the Users page, so unused accounts can be found and disabled.
-- Accounts are never deleted, only disabled: the audit trail keeps referring to them.
ALTER TABLE app_users
    ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN last_login_at TIMESTAMPTZ;
