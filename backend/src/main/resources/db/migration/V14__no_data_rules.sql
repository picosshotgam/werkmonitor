-- "No data" alarm: a machine (or its gateway) stopped sending readings. Without it the dashboard
-- only shows "No recent data" and nobody is told, although the Richtlinie Hämotherapie asks for
-- function monitoring with alarms, not only temperature alarms (see docs/sources.md).
--
-- A NO_DATA rule's threshold is the time without a reading, in seconds. No standard gives a fixed
-- value; monitoring systems make it a setting. It is set here as
--     timeout = the machine's send interval x the number of missed readings allowed.
-- Demo: 6 missed readings. The fridge gateway sends every 5 s (30 s), the freezer and incubator
-- simulator every 2 s (12 s). A hospital sets the number in its risk assessment.
--
-- It is a technical alarm (the monitoring has failed, not the machine), so WARNING; the machine's
-- own local alarm still works. It escalates like any other alarm if nobody acknowledges it.

ALTER TABLE incident_rules DROP CONSTRAINT incident_rules_comparison_operator_check;

ALTER TABLE incident_rules
    ADD CONSTRAINT incident_rules_comparison_operator_check CHECK (
        comparison_operator IN ('GREATER_THAN', 'LESS_THAN', 'DEVIATES_FROM', 'EQUALS', 'NOT_EQUALS', 'NO_DATA')
    ),
    ADD CONSTRAINT incident_rules_no_data_timeout_check CHECK (
        comparison_operator <> 'NO_DATA' OR threshold_value > 0
    );

-- The checker looks up each machine's newest reading by the server's receive time.
CREATE INDEX measurement_batches_machine_received_at_idx
    ON measurement_batches (machine_id, received_at DESC);

INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, threshold_value, unit,
    severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES
    ('5c0d7e21-8b4a-4f39-a6d2-1e9f3b7c2a01', 'BBR-001', 'No data received',
     'dataAgeSeconds', 'NO_DATA', 6 * 5, 's', 'WARNING', 0, 0, 0),
    ('5c0d7e21-8b4a-4f39-a6d2-1e9f3b7c2a02', 'ULT-001', 'No data received',
     'dataAgeSeconds', 'NO_DATA', 6 * 2, 's', 'WARNING', 0, 0, 0),
    ('5c0d7e21-8b4a-4f39-a6d2-1e9f3b7c2a03', 'NICU-001', 'No data received',
     'dataAgeSeconds', 'NO_DATA', 6 * 2, 's', 'WARNING', 0, 0, 0)
ON CONFLICT (machine_id, name) DO NOTHING;
