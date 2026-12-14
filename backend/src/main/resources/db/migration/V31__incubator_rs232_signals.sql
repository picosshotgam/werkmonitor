-- Incubator NICU-001 now reports through its real interface: the RS-232 serial data line of the
-- GE Giraffe OmniBed. Source: Giraffe OmniBed Service Manual 6600-0343-000, Appendix C
-- "RS-232 Serial Data", p. 249-251. See docs/sources.md and network/README.md.
-- The line has no humidifier status, no power source and no fault name; it has the incubator's
-- own alarm codes. So the rules on those values are retired, and one rule reads the codes.

-- 1. Retire the rules whose values the data line does not have. Power loss is still seen:
--    "In the event of a power failure, all serial communication will cease" (p. 249), so the
--    "No data received" rule opens.
UPDATE incident_rules
SET enabled = FALSE, pending_breach_since = NULL, pending_breach_value = NULL, pending_clear_since = NULL
WHERE machine_id = 'NICU-001'
  AND name IN ('Add water', 'Check water reservoir', 'Humidifier failure', 'Humidity probe failure', 'Mains power lost');

INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value, comment)
SELECT gen_random_uuid(), i.id, 'RESOLVED', CURRENT_TIMESTAMP, 'system', i.latest_value,
       'Rule retired: the incubator''s RS-232 data line does not send this value (migration V31).'
FROM incidents i JOIN incident_rules r ON r.id = i.rule_id
WHERE r.machine_id = 'NICU-001' AND r.enabled = FALSE AND i.status = 'ACTIVE';

UPDATE incidents
SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE status = 'ACTIVE'
  AND rule_id IN (SELECT id FROM incident_rules WHERE machine_id = 'NICU-001' AND enabled = FALSE);

-- 2. "Device fault" now reads the incubator's own alarm codes: "If there are multiple alarms,
--    then all of the codes will be listed here" (p. 250). The gateway sends them as text, or
--    NONE. The manual does not say what each code means or its priority: CRITICAL is our choice,
--    because the incubator itself is alarming. Its open incidents are closed first, since the
--    value they were opened on (deviceFault) is no longer sent.
INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value, comment)
SELECT gen_random_uuid(), i.id, 'RESOLVED', CURRENT_TIMESTAMP, 'system', i.latest_value,
       'Rule changed: it now reads the incubator''s RS-232 alarm codes (migration V31).'
FROM incidents i JOIN incident_rules r ON r.id = i.rule_id
WHERE r.machine_id = 'NICU-001' AND r.name = 'Device fault' AND i.status = 'ACTIVE';

UPDATE incidents
SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE status = 'ACTIVE'
  AND rule_id IN (SELECT id FROM incident_rules WHERE machine_id = 'NICU-001' AND name = 'Device fault');

UPDATE incident_rules
SET name = 'Incubator alarm', metric_key = 'incubatorAlarms', comparison_operator = 'NOT_EQUALS',
    match_value = 'NONE', threshold_value = 1, unit = NULL, severity = 'CRITICAL',
    alarm_delay_seconds = 0, clear_delay_seconds = 0, deadband = 0,
    pending_breach_since = NULL, pending_breach_value = NULL, pending_clear_since = NULL
WHERE machine_id = 'NICU-001' AND name = 'Device fault';
