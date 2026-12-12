-- Alarms on a state instead of a number: "running on backup battery" and "door open too long".
-- An EQUALS rule fires when the metric has the rule's match value (compared as text: BATTERY,
-- OPEN, true). The existing alarm delay then means "in this state for longer than".

ALTER TABLE incident_rules DROP CONSTRAINT incident_rules_comparison_operator_check;

ALTER TABLE incident_rules
    ADD COLUMN match_value VARCHAR(100),
    ADD CONSTRAINT incident_rules_comparison_operator_check CHECK (
        comparison_operator IN ('GREATER_THAN', 'LESS_THAN', 'DEVIATES_FROM', 'EQUALS')
    ),
    ADD CONSTRAINT incident_rules_match_value_check CHECK (
        (comparison_operator = 'EQUALS') = (match_value IS NOT NULL)
    );

-- threshold_value is not used by EQUALS rules; it is set to 1 (the value stored while the state matches).
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, match_value, threshold_value, unit,
    severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES
    -- Mains power lost: the unit runs on its backup battery. Cooling (fridge, freezer) or heating
    -- (incubator) has stopped, so this is critical. 5 s rides through a short switch-over.
    ('7d2a9c40-1e5b-4f6a-8c31-2b9e0d4f6a01', 'BBR-001', 'Mains power lost',
     'powerSource', 'EQUALS', 'BATTERY', 1, NULL, 'CRITICAL', 5, 10, 0),
    ('7d2a9c40-1e5b-4f6a-8c31-2b9e0d4f6a02', 'ULT-001', 'Mains power lost',
     'powerSource', 'EQUALS', 'BATTERY', 1, NULL, 'CRITICAL', 5, 10, 0),
    ('7d2a9c40-1e5b-4f6a-8c31-2b9e0d4f6a03', 'NICU-001', 'Mains power lost',
     'powerSource', 'EQUALS', 'BATTERY', 1, NULL, 'CRITICAL', 5, 10, 0),
    -- Door left open. Demo delay 60 s: longer than the simulators' routine openings (fridge 10 s,
    -- incubator 5 s), shorter than the door-left-open scenario (75 s). Real fridges alarm after
    -- about 1-3 minutes. The freezer already has its own rule on doorOpenSeconds (V9).
    ('7d2a9c40-1e5b-4f6a-8c31-2b9e0d4f6a04', 'BBR-001', 'Door open too long',
     'doorStatus', 'EQUALS', 'OPEN', 1, NULL, 'WARNING', 60, 0, 0),
    ('7d2a9c40-1e5b-4f6a-8c31-2b9e0d4f6a05', 'NICU-001', 'Access door open too long',
     'accessDoorOpen', 'EQUALS', 'true', 1, NULL, 'WARNING', 60, 0, 0)
ON CONFLICT (machine_id, name) DO NOTHING;
