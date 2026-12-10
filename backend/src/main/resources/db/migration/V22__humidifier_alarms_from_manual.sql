-- Incubator humidifier alarms as a real incubator has them, instead of the demo humidity alarm (V21).
-- Source: GE/Ohmeda Giraffe OmniBed Operator's Manual 6600-0342-011, pages 1-15 and 1-17 (see
-- docs/sources.md). The incubator controls humidity itself (servo-humidifier) and alarms on the
-- humidifier, not on humidity off its setpoint:
--   Add Water               reservoir low on water              informational priority
--   Check Water Reservoir   reservoir missing or not inserted   informational priority
--   Humidity Probe Failure  probe open or shorted               high priority
--   Humidifier Failure      humidifier heater failed            high priority
-- The incubator reports these as one status value, humidifierStatus (OK when all is fine).
-- The manual gives no delay: the alarm shows when the condition is detected.

-- 1. Retire the demo humidity alarm; close an incident still open on it, with an audit entry.
UPDATE incident_rules
SET enabled = FALSE, pending_breach_since = NULL, pending_breach_value = NULL, pending_clear_since = NULL
WHERE id = '3b8e2f4a-6c1d-4e7f-9a20-5d4c3b2a1f03';

INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value, comment)
SELECT gen_random_uuid(), id, 'RESOLVED', CURRENT_TIMESTAMP, 'system', latest_value,
       'Rule retired: replaced by the humidifier alarms from the manufacturer''s manual (migration V22).'
FROM incidents
WHERE rule_id = '3b8e2f4a-6c1d-4e7f-9a20-5d4c3b2a1f03' AND status = 'ACTIVE';

UPDATE incidents
SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE rule_id = '3b8e2f4a-6c1d-4e7f-9a20-5d4c3b2a1f03' AND status = 'ACTIVE';

-- 2. The four humidifier alarms. Our app has two levels: informational -> WARNING, high -> CRITICAL.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, match_value, threshold_value, unit,
    severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES
    ('7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e01', 'NICU-001', 'Add water',
     'humidifierStatus', 'EQUALS', 'ADD_WATER', 1, NULL, 'WARNING', 0, 0, 0),
    ('7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e02', 'NICU-001', 'Check water reservoir',
     'humidifierStatus', 'EQUALS', 'RESERVOIR_MISSING', 1, NULL, 'WARNING', 0, 0, 0),
    ('7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e03', 'NICU-001', 'Humidity probe failure',
     'humidifierStatus', 'EQUALS', 'PROBE_FAILURE', 1, NULL, 'CRITICAL', 0, 0, 0),
    ('7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e04', 'NICU-001', 'Humidifier failure',
     'humidifierStatus', 'EQUALS', 'HUMIDIFIER_FAILURE', 1, NULL, 'CRITICAL', 0, 0, 0)
ON CONFLICT (machine_id, name) DO NOTHING;
