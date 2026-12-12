-- Incubator humidity alarm that follows the humidity setpoint, like the temperature alarm (V10).
-- Very premature babies lose water through their immature skin, so staff prescribe a humidity
-- (guidelines range from about 60 to 85 % in the first week, then lower; see docs/sources.md).
-- No freely available standard gives a fixed alarm limit: ± 10 %RH, the delays and the dead band
-- are demo values, to be set by the hospital and the incubator's manufacturer.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, reference_metric_key, threshold_value,
    unit, severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES
    ('3b8e2f4a-6c1d-4e7f-9a20-5d4c3b2a1f03', 'NICU-001', 'Humidity off setpoint',
     'relativeHumidity', 'DEVIATES_FROM', 'humiditySetpoint', 10.0,
     '%RH', 'WARNING', 10, 10, 2.0)
ON CONFLICT (machine_id, name) DO NOTHING;
