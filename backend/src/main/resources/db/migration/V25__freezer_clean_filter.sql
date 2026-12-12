-- Freezer: "Clean Filter" notification from the freezer itself.
-- Source: Thermo Scientific TSX Series Installation and Operation 328442H01 Rev. L (01/2021),
-- Appendix A Alarm Summary p. 50: "Clean Filter Active", no tone, yellow, "Recommend to clean the
-- filter and condenser". Maintenance p. 36: clean the condenser filters every two or three months,
-- the condenser at least every six months. See docs/sources.md.
-- The freezer decides when the filter is dirty and reports filterStatus = CLEAN_FILTER; we show it at once.
-- It is a notification in the manual (no tone), so WARNING, our lowest level.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, match_value, threshold_value,
    unit, severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES ('5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d01', 'ULT-001', 'Clean filter',
        'filterStatus', 'EQUALS', 'CLEAN_FILTER', 1,
        NULL, 'WARNING', 0, 0, 0)
ON CONFLICT (machine_id, name) DO NOTHING;
