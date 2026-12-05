-- Demo-only backup battery rules. The simulators report backupBatteryLevel in percent;
-- the battery drains while a unit runs without mains power (power-failure scenario).
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, threshold_value, unit, severity
)
VALUES
    ('3b7c1e52-6a1d-4f0e-9c21-5d0a7e4b2101', 'BBR-001', 'Demo backup battery low',
     'backupBatteryLevel', 'LESS_THAN', 30, '%', 'WARNING'),
    ('3b7c1e52-6a1d-4f0e-9c21-5d0a7e4b2102', 'ULT-001', 'Demo backup battery low',
     'backupBatteryLevel', 'LESS_THAN', 30, '%', 'WARNING'),
    ('3b7c1e52-6a1d-4f0e-9c21-5d0a7e4b2103', 'NICU-001', 'Demo backup battery low',
     'backupBatteryLevel', 'LESS_THAN', 30, '%', 'WARNING')
ON CONFLICT (machine_id, name) DO NOTHING;
