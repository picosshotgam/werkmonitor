-- The machines' own fault codes. Every unit reports deviceFault: NONE when it is fine, otherwise a
-- code such as PROBE_FAULT. A broken probe or fan is serious even while the temperature still
-- looks normal, so any code other than NONE opens a critical alarm.
-- NOT_EQUALS is the opposite of EQUALS: the alarm state is any value other than match_value.

ALTER TABLE incident_rules DROP CONSTRAINT incident_rules_comparison_operator_check;
ALTER TABLE incident_rules DROP CONSTRAINT incident_rules_match_value_check;

ALTER TABLE incident_rules
    ADD CONSTRAINT incident_rules_comparison_operator_check CHECK (
        comparison_operator IN ('GREATER_THAN', 'LESS_THAN', 'DEVIATES_FROM', 'EQUALS', 'NOT_EQUALS')
    ),
    ADD CONSTRAINT incident_rules_match_value_check CHECK (
        (comparison_operator IN ('EQUALS', 'NOT_EQUALS')) = (match_value IS NOT NULL)
    );

-- Demo codes (not a real manufacturer's list). 5 s alarm delay rides through a one-off glitch.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, match_value, threshold_value, unit,
    severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES
    ('9e4b1c72-3a5d-4f80-b6e1-7c2d8a0f5b01', 'BBR-001', 'Device fault',
     'deviceFault', 'NOT_EQUALS', 'NONE', 1, NULL, 'CRITICAL', 5, 10, 0),
    ('9e4b1c72-3a5d-4f80-b6e1-7c2d8a0f5b02', 'ULT-001', 'Device fault',
     'deviceFault', 'NOT_EQUALS', 'NONE', 1, NULL, 'CRITICAL', 5, 10, 0),
    ('9e4b1c72-3a5d-4f80-b6e1-7c2d8a0f5b03', 'NICU-001', 'Device fault',
     'deviceFault', 'NOT_EQUALS', 'NONE', 1, NULL, 'CRITICAL', 5, 10, 0)
ON CONFLICT (machine_id, name) DO NOTHING;
