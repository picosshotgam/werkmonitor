-- Freezer ULT-001 now reports through its real interface: Modbus ASCII on the "Remote Serial" port.
-- Source: Thermo Scientific TSX Series 328442H01 Rev. L (01/2021), Appendix D, p. 63-74 (register
-- table) and Appendix A (alarm summary). See docs/sources.md and network/README.md.
-- The register table has no door timer and no compressor sump temperature, so two rules change.

-- 1. Door: the table gives the door state (0x670 b9 Door1 Open), not how long it has been open.
--    "Door open for greater than 3 minutes will cause door open alarm" (p. 46): the rule now checks
--    doorOpen = true with a 180 s alarm delay, like the fridge's door rule.
UPDATE incident_rules
SET metric_key = 'doorOpen', comparison_operator = 'EQUALS', match_value = 'true', threshold_value = 1,
    unit = NULL, alarm_delay_seconds = 180, clear_delay_seconds = 0, deadband = 0,
    pending_breach_since = NULL, pending_breach_value = NULL, pending_clear_since = NULL
WHERE machine_id = 'ULT-001' AND name = 'Door open too long';

-- 2. Compressor: the table has only the freezer's own verdict, 0x514 b7 "Health of compressor
--    (sump temp)" (p. 71). The freezer compares the sump temperature with its own setpoint
--    (default 94 °C, p. 18); the notification has no tone (p. 50). So WARNING, at once.
UPDATE incident_rules
SET enabled = FALSE, pending_breach_since = NULL, pending_breach_value = NULL, pending_clear_since = NULL
WHERE machine_id = 'ULT-001' AND name = 'Compressor temperature high';

INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value, comment)
SELECT gen_random_uuid(), i.id, 'RESOLVED', CURRENT_TIMESTAMP, 'system', i.latest_value,
       'Rule retired: the freezer''s Modbus table reports compressor health, not the temperature (migration V30).'
FROM incidents i JOIN incident_rules r ON r.id = i.rule_id
WHERE r.machine_id = 'ULT-001' AND r.name = 'Compressor temperature high' AND i.status = 'ACTIVE';

UPDATE incidents
SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE status = 'ACTIVE'
  AND rule_id IN (SELECT id FROM incident_rules WHERE machine_id = 'ULT-001' AND name = 'Compressor temperature high');

INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, match_value, threshold_value,
    unit, severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES ('7d8e9f0a-1b2c-4d3e-8f4a-5b6c7d8e9f01', 'ULT-001', 'Compressor health',
        'compressorHealth', 'EQUALS', 'ALARM', 1,
        NULL, 'WARNING', 0, 0, 0)
ON CONFLICT (machine_id, name) DO NOTHING;
