-- Incubator alarm limits from a real incubator instead of demo values.
-- Source: GE/Ohmeda Giraffe OmniBed Operator's Manual 6600-0342-011 (2001), pages 1-11 to 1-17,
-- alarm table p. 1-16 (see docs/sources.md). One manufacturer; a hospital uses the manual of the
-- incubator it owns.
--
--   High Air Temp   more than 1.5 °C over the air set temperature     air mode   priority 2
--   Low Air Temp    more than 3.0 °C under the air set temperature    air mode   priority 2
--   Baby Hot        1.0 °C over the skin (baby) set temperature        baby mode  priority 2
--   Baby Cold       1.0 °C under the skin (baby) set temperature       baby mode  priority 2
--   Air Temp >38°C  set temperature below 37 °C, heater shuts off      all modes  priority 1
--   Air Temp >40°C  set temperature above 37 °C, heater shuts off      all modes  priority 1
--   Power Failure   at once                                            all modes  priority 1
--   Fan Failure     at once                                            all modes  priority 1
-- Priority 1 -> CRITICAL, priority 2 -> WARNING. The manual gives no alarm delay: 0 s.
-- The clear delay and dead band stay: they only stop an alarm from flickering (ISA-18.2).
-- The manual has no "door open too long" and no "battery low" alarm, so ours are switched off for
-- the incubator (an open door shows up as Low Air Temp, as the manual explains).

-- 1. A rule may compare the value with a reference (e.g. the setpoint) using > or <, so the high
--    and low limits can differ (+1.5 / -3.0). And a condition may be numeric (setpoint < 37).
ALTER TABLE incident_rules DROP CONSTRAINT incident_rules_reference_check;
ALTER TABLE incident_rules
    ADD CONSTRAINT incident_rules_reference_check CHECK (
        comparison_operator <> 'DEVIATES_FROM' OR reference_metric_key IS NOT NULL
    ),
    ADD CONSTRAINT incident_rules_reference_operator_check CHECK (
        reference_metric_key IS NULL OR comparison_operator IN ('GREATER_THAN', 'LESS_THAN', 'DEVIATES_FROM')
    ),
    ADD COLUMN condition_operator VARCHAR(20) NOT NULL DEFAULT 'EQUALS'
        CHECK (condition_operator IN ('EQUALS', 'LESS_THAN', 'AT_LEAST'));

-- 2. Switch off the demo rules of the incubator and close their open incidents, with an audit entry.
CREATE TEMP TABLE retired_rules AS
SELECT id FROM incident_rules
WHERE machine_id = 'NICU-001'
  AND name IN ('Incubator high air temperature', 'Air temperature off setpoint',
               'Skin temperature off setpoint', 'Access door open too long', 'Backup battery low');

UPDATE incident_rules
SET enabled = FALSE, pending_breach_since = NULL, pending_breach_value = NULL, pending_clear_since = NULL
WHERE id IN (SELECT id FROM retired_rules);

INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value, comment)
SELECT gen_random_uuid(), id, 'RESOLVED', CURRENT_TIMESTAMP, 'system', latest_value,
       'Rule retired: replaced by the limits from the incubator manufacturer''s manual (migration V23).'
FROM incidents
WHERE rule_id IN (SELECT id FROM retired_rules) AND status = 'ACTIVE';

UPDATE incidents
SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE rule_id IN (SELECT id FROM retired_rules) AND status = 'ACTIVE';

-- 3. Power failure and fan failure (device fault) alarm at once, as in the manual.
UPDATE incident_rules SET alarm_delay_seconds = 0
WHERE machine_id = 'NICU-001' AND name IN ('Mains power lost', 'Device fault');

-- 4. The temperature alarms from the manual.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, reference_metric_key, threshold_value,
    unit, severity, alarm_delay_seconds, clear_delay_seconds, deadband,
    condition_metric_key, condition_operator, condition_value
)
VALUES
    ('9a4b5c6d-7e8f-4a1b-9c2d-3e4f5a6b7c01', 'NICU-001', 'High air temperature',
     'airTemperature', 'GREATER_THAN', 'setpointTemperature', 1.5,
     '°C', 'WARNING', 0, 10, 0.2, 'controlMode', 'EQUALS', 'AIR'),
    ('9a4b5c6d-7e8f-4a1b-9c2d-3e4f5a6b7c02', 'NICU-001', 'Low air temperature',
     'airTemperature', 'LESS_THAN', 'setpointTemperature', -3.0,
     '°C', 'WARNING', 0, 10, 0.2, 'controlMode', 'EQUALS', 'AIR'),
    ('9a4b5c6d-7e8f-4a1b-9c2d-3e4f5a6b7c03', 'NICU-001', 'Baby hot (skin temperature)',
     'skinTemperature', 'GREATER_THAN', 'setpointTemperature', 1.0,
     '°C', 'WARNING', 0, 10, 0.1, 'controlMode', 'EQUALS', 'SKIN'),
    ('9a4b5c6d-7e8f-4a1b-9c2d-3e4f5a6b7c04', 'NICU-001', 'Baby cold (skin temperature)',
     'skinTemperature', 'LESS_THAN', 'setpointTemperature', -1.0,
     '°C', 'WARNING', 0, 10, 0.1, 'controlMode', 'EQUALS', 'SKIN'),
    -- The manual says "below 37" and "above 37"; at exactly 37 °C we use the 40 °C limit.
    ('9a4b5c6d-7e8f-4a1b-9c2d-3e4f5a6b7c05', 'NICU-001', 'Air temperature over 38 °C',
     'airTemperature', 'GREATER_THAN', NULL, 38.0,
     '°C', 'CRITICAL', 0, 10, 0.2, 'setpointTemperature', 'LESS_THAN', '37'),
    ('9a4b5c6d-7e8f-4a1b-9c2d-3e4f5a6b7c06', 'NICU-001', 'Air temperature over 40 °C',
     'airTemperature', 'GREATER_THAN', NULL, 40.0,
     '°C', 'CRITICAL', 0, 10, 0.2, 'setpointTemperature', 'AT_LEAST', '37')
ON CONFLICT (machine_id, name) DO NOTHING;
