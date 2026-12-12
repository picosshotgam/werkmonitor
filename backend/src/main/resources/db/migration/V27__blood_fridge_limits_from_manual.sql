-- Blood bank refrigerator limits from a real device instead of demo values.
-- Source: Thermo Scientific Blood Bank Refrigerators TSX Series, Installation and Operation
-- 327930H01 Rev. J (February 2021), section 9.7 Alarms, p. 31 (see docs/sources.md):
--   "Default cold and warm alarm values are 2°C and 5.5°C."
--   The alarm sounds "when there is a power failure, temperature alarm condition, or when the door is
--   ajar for approximately 3 minutes with default door alarm setting."
-- Both alarm values lie inside the +2 to +6 °C of the German Hämotherapie guideline.
-- The manual gives no alarm delay for temperature or power: 0 s. Clear delay and dead band stay
-- (they only stop flickering, ISA-18.2).
-- The manual has a "Battery low" indicator that the refrigerator decides itself, but no battery
-- percentage limit, so our 30 % rule is switched off; the battery level is still shown.

UPDATE incident_rules SET threshold_value = 2.0, alarm_delay_seconds = 0
WHERE machine_id = 'BBR-001' AND name = 'Low temperature';

UPDATE incident_rules SET threshold_value = 5.5, alarm_delay_seconds = 0
WHERE machine_id = 'BBR-001' AND name = 'High temperature';

UPDATE incident_rules SET alarm_delay_seconds = 180
WHERE machine_id = 'BBR-001' AND name = 'Door open too long';

UPDATE incident_rules SET alarm_delay_seconds = 0
WHERE machine_id = 'BBR-001' AND name = 'Mains power lost';

-- Switch off the demo battery rule and close its open incidents, with an audit entry.
UPDATE incident_rules
SET enabled = FALSE, pending_breach_since = NULL, pending_breach_value = NULL, pending_clear_since = NULL
WHERE machine_id = 'BBR-001' AND name = 'Backup battery low';

INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value, comment)
SELECT gen_random_uuid(), i.id, 'RESOLVED', CURRENT_TIMESTAMP, 'system', i.latest_value,
       'Rule retired: the refrigerator manual has no battery percentage limit (migration V27).'
FROM incidents i JOIN incident_rules r ON r.id = i.rule_id
WHERE r.machine_id = 'BBR-001' AND r.name = 'Backup battery low' AND i.status = 'ACTIVE';

UPDATE incidents
SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE status = 'ACTIVE'
  AND rule_id IN (SELECT id FROM incident_rules WHERE machine_id = 'BBR-001' AND name = 'Backup battery low');
