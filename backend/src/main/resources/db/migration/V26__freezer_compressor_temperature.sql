-- Freezer: compressor temperature notification.
-- Source: Thermo Scientific TSX Series Installation and Operation 328442H01 Rev. L (01/2021):
--   p. 18 (Settings): "Compressor Temperature: It is an alarm setpoint for the second stage compressor
--   sump temperature. The range is 70°C to 98°C. Default is 94°C."
--   p. 50 (Appendix A): "Compressor Temperature" notification, no tone, yellow, "Contact customer service".
-- The same manual lists "Unit compressors run continuously" only as a troubleshooting symptom
-- (p. 40: low setpoint, frost, dirty condenser, damaged gasket), not as an alarm, so there is no
-- run-time rule here. See docs/sources.md.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, threshold_value,
    unit, severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES ('5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d02', 'ULT-001', 'Compressor temperature high',
        'compressorTemperature', 'GREATER_THAN', 94.0,
        '°C', 'WARNING', 0, 10, 1.0)
ON CONFLICT (machine_id, name) DO NOTHING;
