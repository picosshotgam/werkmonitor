-- Alarm management: on/off delays, dead band (hysteresis), acknowledgement and an append-only
-- audit trail. Concepts follow ISA-18.2 / IEC 62682 (alarm states) and IEC 60601-1-8 (alarm delays).

-- 1. Rule settings and the per-rule pending state used by the delays.
ALTER TABLE incident_rules
    ADD COLUMN alarm_delay_seconds INTEGER NOT NULL DEFAULT 0 CHECK (alarm_delay_seconds >= 0),
    ADD COLUMN clear_delay_seconds INTEGER NOT NULL DEFAULT 0 CHECK (clear_delay_seconds >= 0),
    ADD COLUMN deadband DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (deadband >= 0),
    -- First reading outside the limit while no incident is open yet (alarm delay running).
    ADD COLUMN pending_breach_since TIMESTAMPTZ,
    ADD COLUMN pending_breach_value DOUBLE PRECISION,
    -- First reading back inside limit minus dead band while an incident is open (clear delay running).
    ADD COLUMN pending_clear_since TIMESTAMPTZ;

-- 2. Incident details: when the condition started, the worst value, and the acknowledgement.
ALTER TABLE incidents
    ADD COLUMN condition_started_at TIMESTAMPTZ,
    ADD COLUMN peak_value DOUBLE PRECISION,
    ADD COLUMN acknowledged_at TIMESTAMPTZ,
    ADD COLUMN acknowledged_by VARCHAR(100),
    ADD COLUMN acknowledgement_comment VARCHAR(500);

UPDATE incidents
SET condition_started_at = opened_at,
    peak_value = CASE
        WHEN (SELECT comparison_operator FROM incident_rules r WHERE r.id = incidents.rule_id) = 'LESS_THAN'
            THEN LEAST(trigger_value, latest_value)
        ELSE GREATEST(trigger_value, latest_value)
    END;

ALTER TABLE incidents
    ALTER COLUMN condition_started_at SET NOT NULL,
    ALTER COLUMN peak_value SET NOT NULL,
    ADD CONSTRAINT incident_acknowledgement_complete CHECK (
        (acknowledged_at IS NULL AND acknowledged_by IS NULL AND acknowledgement_comment IS NULL)
        OR (acknowledged_at IS NOT NULL AND acknowledged_by IS NOT NULL AND acknowledgement_comment IS NOT NULL)
    );

-- Open alerts = still active, or back to normal but not yet acknowledged.
CREATE INDEX incidents_unacknowledged_idx
    ON incidents (opened_at DESC)
    WHERE acknowledged_at IS NULL;

-- 3. Append-only audit trail.
CREATE TABLE incident_events (
    id UUID PRIMARY KEY,
    incident_id UUID NOT NULL REFERENCES incidents (id),
    event_type VARCHAR(20) NOT NULL CHECK (event_type IN ('OPENED', 'ACKNOWLEDGED', 'RESOLVED')),
    occurred_at TIMESTAMPTZ NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actor VARCHAR(100) NOT NULL,
    value DOUBLE PRECISION,
    comment VARCHAR(500)
);

CREATE INDEX incident_events_incident_idx
    ON incident_events (incident_id, occurred_at);

CREATE FUNCTION incident_events_append_only() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'incident_events is an append-only audit trail; % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER incident_events_no_update_or_delete
    BEFORE UPDATE OR DELETE ON incident_events
    FOR EACH ROW EXECUTE FUNCTION incident_events_append_only();

-- Back-fill the trail for incidents recorded before this migration.
INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value)
SELECT gen_random_uuid(), id, 'OPENED', opened_at, 'system', trigger_value FROM incidents;

INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value)
SELECT gen_random_uuid(), id, 'RESOLVED', resolved_at, 'system', latest_value
FROM incidents WHERE status = 'RESOLVED';

-- Incidents that were already resolved before acknowledgement existed are closed by the system,
-- with a note saying so, instead of asking staff to acknowledge old test data.
UPDATE incidents
SET acknowledged_at = resolved_at,
    acknowledged_by = 'system',
    acknowledgement_comment = 'Resolved before acknowledgement was introduced (migration V7).'
WHERE status = 'RESOLVED';

INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, comment)
SELECT gen_random_uuid(), id, 'ACKNOWLEDGED', acknowledged_at, acknowledged_by, acknowledgement_comment
FROM incidents WHERE acknowledged_at IS NOT NULL;

-- 4. Demo delays and dead bands. The simulators compress time (a power cut lasts 45 s instead of
-- hours), so these delays are seconds. Typical real values: 10–15 min for a blood fridge or ULT
-- freezer temperature alarm, a few minutes for an incubator. Not approved hospital alarm limits.
UPDATE incident_rules SET alarm_delay_seconds = 10, clear_delay_seconds = 10, deadband = 0.2
WHERE machine_id = 'BBR-001' AND metric_key = 'internalTemperature';

UPDATE incident_rules SET alarm_delay_seconds = 10, clear_delay_seconds = 10, deadband = 1.0
WHERE machine_id = 'ULT-001' AND metric_key = 'chamberTemperature';

UPDATE incident_rules SET alarm_delay_seconds = 10, clear_delay_seconds = 10, deadband = 0.2
WHERE machine_id = 'NICU-001' AND metric_key = 'airTemperature';

UPDATE incident_rules SET alarm_delay_seconds = 5, clear_delay_seconds = 10, deadband = 5
WHERE metric_key = 'backupBatteryLevel';
