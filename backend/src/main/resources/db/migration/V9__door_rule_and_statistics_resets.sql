-- 1. Freezer "door open too long" alarm. The freezer reports doorOpenSeconds: how long the door
--    has been open right now (0 when closed). 60 s is a demo value; ULT freezers typically
--    alarm after 1-2 minutes. The door time is real time, not compressed.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, threshold_value, unit, severity,
    alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES ('6c1f0e7a-2b5d-4c8e-9f31-7a4d2e9b1c01', 'ULT-001', 'Door open too long',
        'doorOpenSeconds', 'GREATER_THAN', 60, 's', 'WARNING', 0, 0, 0)
ON CONFLICT (machine_id, name) DO NOTHING;

-- 2. Resets of the door and min/max statistics, like the Reset buttons on the freezer's display.
--    Each reset is kept, with who did it, as an append-only record.
CREATE TABLE statistics_resets (
    id UUID PRIMARY KEY,
    machine_id VARCHAR(100) NOT NULL REFERENCES equipment (machine_id),
    reset_at TIMESTAMPTZ NOT NULL,
    reset_by VARCHAR(100) NOT NULL,
    comment VARCHAR(500)
);

CREATE INDEX statistics_resets_machine_idx
    ON statistics_resets (machine_id, reset_at DESC);

CREATE FUNCTION append_only_table() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION '% is an append-only audit table; % is not allowed', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER statistics_resets_no_update_or_delete
    BEFORE UPDATE OR DELETE ON statistics_resets
    FOR EACH ROW EXECUTE FUNCTION append_only_table();

CREATE TRIGGER statistics_resets_no_truncate
    BEFORE TRUNCATE ON statistics_resets
    FOR EACH STATEMENT EXECUTE FUNCTION append_only_table();
