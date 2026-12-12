-- Freezer: replace the last demo values with the Thermo Scientific TSX freezer manual.
-- Source: TSX Series Installation and Operation 328442H01 Rev. L (01/2021), see docs/sources.md:
--   p. 46 (Appendix A): "Door open for greater than 3 minutes will cause door open alarm", high priority.
--   p. 47: "System Battery Low" is a notification the freezer decides itself ("System battery is XX.XV.
--   Recommend replacing battery"); no percentage limit, so our 30 % rule is switched off.
--   p. 47-50: Power Failure Alarm and Refrigeration System Failure are high priority; no delay is given.
-- The warm/cold limits (-70 / -90 °C) are set by the hospital; the manual allows the warm alarm from
-- -40 °C to within 5 °C of the setpoint and the cold alarm from -99 °C to within 5 °C (p. 18).

UPDATE incident_rules SET threshold_value = 180
WHERE machine_id = 'ULT-001' AND name = 'Door open too long';

UPDATE incident_rules SET alarm_delay_seconds = 0
WHERE machine_id = 'ULT-001' AND name IN ('Mains power lost', 'Device fault');

UPDATE incident_rules
SET enabled = FALSE, pending_breach_since = NULL, pending_breach_value = NULL, pending_clear_since = NULL
WHERE machine_id = 'ULT-001' AND name = 'Backup battery low';

INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value, comment)
SELECT gen_random_uuid(), i.id, 'RESOLVED', CURRENT_TIMESTAMP, 'system', i.latest_value,
       'Rule retired: the freezer manual has no battery percentage limit (migration V28).'
FROM incidents i JOIN incident_rules r ON r.id = i.rule_id
WHERE r.machine_id = 'ULT-001' AND r.name = 'Backup battery low' AND i.status = 'ACTIVE';

UPDATE incidents
SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE status = 'ACTIVE'
  AND rule_id IN (SELECT id FROM incident_rules WHERE machine_id = 'ULT-001' AND name = 'Backup battery low');
