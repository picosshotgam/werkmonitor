-- "Battery low" as the machines themselves report it. The manuals give no battery percentage:
-- the fridge and the freezer decide themselves when their alarm battery is low.
--
-- Blood fridge: Thermo Scientific TSX Blood Bank Refrigerators 327930H01 Rev. J (02/2021),
-- p. 26 "Battery low - illuminates when the backup battery is low", p. 32 low battery icon,
-- p. 39 troubleshooting "Low battery icon is lit: 12V backup battery needs to be replaced".
-- The gateway reads the indicator (coil 3) and sends batteryStatus = LOW.
--
-- Freezer: Thermo Scientific TSX Series 328442H01 Rev. L (01/2021), Appendix A Alarm Summary p. 47:
-- "System Battery Low", priority None, yellow, no tone ("Recommend replacing battery").
--
-- Both are notifications, not alarms with a tone, so WARNING, our lowest level, shown at once.
-- The incubator manual (GE Giraffe OmniBed) has no battery-low alarm, so no rule for NICU-001.
-- See docs/sources.md.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, match_value, threshold_value,
    unit, severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES ('6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e01', 'BBR-001', 'Battery low',
        'batteryStatus', 'EQUALS', 'LOW', 1,
        NULL, 'WARNING', 0, 0, 0),
       ('6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e02', 'ULT-001', 'Battery low',
        'batteryStatus', 'EQUALS', 'LOW', 1,
        NULL, 'WARNING', 0, 0, 0)
ON CONFLICT (machine_id, name) DO NOTHING;
