CREATE TABLE incident_rules (
    id UUID PRIMARY KEY,
    machine_id VARCHAR(100) NOT NULL REFERENCES equipment (machine_id),
    name VARCHAR(150) NOT NULL,
    metric_key VARCHAR(100) NOT NULL,
    comparison_operator VARCHAR(20) NOT NULL CHECK (
        comparison_operator IN ('GREATER_THAN', 'LESS_THAN')
    ),
    threshold_value DOUBLE PRECISION NOT NULL,
    unit VARCHAR(32),
    severity VARCHAR(16) NOT NULL CHECK (severity IN ('WARNING', 'CRITICAL')),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    last_evaluated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT incident_rule_machine_name_unique UNIQUE (machine_id, name)
);

CREATE INDEX incident_rules_machine_enabled_idx
    ON incident_rules (machine_id, enabled);

CREATE TABLE incidents (
    id UUID PRIMARY KEY,
    rule_id UUID NOT NULL REFERENCES incident_rules (id),
    status VARCHAR(16) NOT NULL CHECK (status IN ('ACTIVE', 'RESOLVED')),
    trigger_value DOUBLE PRECISION NOT NULL,
    latest_value DOUBLE PRECISION NOT NULL,
    opened_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    resolved_at TIMESTAMPTZ,
    CONSTRAINT incident_resolution_state_consistent CHECK (
        (status = 'ACTIVE' AND resolved_at IS NULL)
        OR (status = 'RESOLVED' AND resolved_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX incidents_one_active_per_rule_idx
    ON incidents (rule_id)
    WHERE status = 'ACTIVE';

CREATE INDEX incidents_rule_opened_at_idx
    ON incidents (rule_id, opened_at DESC);

INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, threshold_value, unit, severity
)
VALUES
    ('8d92a95f-cc54-4acd-9c79-179fbc616d36', 'BBR-001', 'Demo high temperature',
     'internalTemperature', 'GREATER_THAN', 5.5, '°C', 'WARNING'),
    ('8f2a9c33-3c31-4bb8-864d-746c0eac0eb1', 'BBR-001', 'Demo low temperature',
     'internalTemperature', 'LESS_THAN', 2.5, '°C', 'WARNING');
