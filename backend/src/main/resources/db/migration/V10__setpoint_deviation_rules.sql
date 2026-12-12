-- Incubator alarms that follow the setpoint, like a real incubator, instead of fixed limits.
-- A fixed "low air temperature < 35.5 °C" alarm is wrong as soon as staff choose another set
-- temperature: air 34.5 °C at set 35.0 °C is fine, but would alarm.

-- 1. New comparison: value minus a reference metric, outside ± threshold. The rule can also be
--    limited to one operating mode (condition metric = condition value).
ALTER TABLE incident_rules DROP CONSTRAINT incident_rules_comparison_operator_check;

ALTER TABLE incident_rules
    ADD COLUMN reference_metric_key VARCHAR(100),
    ADD COLUMN condition_metric_key VARCHAR(100),
    ADD COLUMN condition_value VARCHAR(100),
    ADD CONSTRAINT incident_rules_comparison_operator_check CHECK (
        comparison_operator IN ('GREATER_THAN', 'LESS_THAN', 'DEVIATES_FROM')
    ),
    ADD CONSTRAINT incident_rules_reference_check CHECK (
        (comparison_operator = 'DEVIATES_FROM') = (reference_metric_key IS NOT NULL)
    ),
    ADD CONSTRAINT incident_rules_deviation_positive_check CHECK (
        comparison_operator <> 'DEVIATES_FROM' OR threshold_value > 0
    ),
    ADD CONSTRAINT incident_rules_condition_check CHECK (
        (condition_metric_key IS NULL) = (condition_value IS NULL)
    );

-- 2. Retire the fixed low air temperature rule. The fixed high rule (> 38 °C) stays: incubators
--    have an absolute overtemperature alarm whatever the setpoint. Close an incident that is still
--    open on the retired rule, with an audit entry, so it does not stay active forever.
UPDATE incident_rules
SET enabled = FALSE, pending_breach_since = NULL, pending_breach_value = NULL, pending_clear_since = NULL
WHERE id = 'f536a0f1-750e-4a62-a0dc-b8ef72555104';

INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value, comment)
SELECT gen_random_uuid(), id, 'RESOLVED', CURRENT_TIMESTAMP, 'system', latest_value,
       'Rule retired: replaced by the setpoint deviation alarms (migration V10).'
FROM incidents
WHERE rule_id = 'f536a0f1-750e-4a62-a0dc-b8ef72555104' AND status = 'ACTIVE';

UPDATE incidents
SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE rule_id = 'f536a0f1-750e-4a62-a0dc-b8ef72555104' AND status = 'ACTIVE';

-- 3. Deviation alarms, one per control mode. Demo values, not approved limits: they are tighter
--    than real incubator alarms so that the simulator's short excursions trigger them.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, reference_metric_key, threshold_value,
    unit, severity, alarm_delay_seconds, clear_delay_seconds, deadband, condition_metric_key, condition_value
)
VALUES
    ('3b8e2f4a-6c1d-4e7f-9a20-5d4c3b2a1f01', 'NICU-001', 'Air temperature off setpoint',
     'airTemperature', 'DEVIATES_FROM', 'setpointTemperature', 1.0,
     '°C', 'WARNING', 10, 10, 0.2, 'controlMode', 'AIR'),
    ('3b8e2f4a-6c1d-4e7f-9a20-5d4c3b2a1f02', 'NICU-001', 'Skin temperature off setpoint',
     'skinTemperature', 'DEVIATES_FROM', 'setpointTemperature', 0.5,
     '°C', 'WARNING', 10, 10, 0.1, 'controlMode', 'SKIN')
ON CONFLICT (machine_id, name) DO NOTHING;
