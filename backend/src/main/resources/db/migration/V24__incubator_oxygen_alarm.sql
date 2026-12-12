-- Incubator oxygen: alarm when the measured oxygen is more than 3 % above or below the oxygen setpoint.
-- Source: Dräger instructions for use, Isolette 8000 plus ("alarm limit default is ± 3% from the set
-- point", adjustable 3-5 %) and Air-Shields Isolette C2000 ("± 3% limit", "Low Oxygen%" / "High Oxygen%").
-- See docs/sources.md. The GE Giraffe OmniBed manual has no oxygen control (only free-flow oxygen
-- with an external servo system).
-- No alarm delay is given in the source: 0 s. Clear delay and dead band only stop flickering.
-- The source found does not state the alarm priority; WARNING here (see docs/sources.md).
-- Air probe failure / disconnect (GE manual, high priority) needs no new rule: the incubator reports
-- it as a deviceFault code and the existing critical "Device fault" rule alarms at once.
INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, reference_metric_key, threshold_value,
    unit, severity, alarm_delay_seconds, clear_delay_seconds, deadband
)
VALUES ('9a4b5c6d-7e8f-4a1b-9c2d-3e4f5a6b7c11', 'NICU-001', 'Oxygen off setpoint',
        'oxygenConcentration', 'DEVIATES_FROM', 'oxygenSetpoint', 3.0,
        '%', 'WARNING', 0, 10, 0.5)
ON CONFLICT (machine_id, name) DO NOTHING;
