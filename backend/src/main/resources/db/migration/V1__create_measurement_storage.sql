CREATE TABLE equipment (
    machine_id VARCHAR(100) PRIMARY KEY,
    display_name VARCHAR(150) NOT NULL,
    equipment_type VARCHAR(80) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO equipment (machine_id, display_name, equipment_type)
VALUES ('BBR-001', 'Demo blood refrigerator', 'BLOOD_REFRIGERATOR');

CREATE TABLE measurement_batches (
    id UUID PRIMARY KEY,
    machine_id VARCHAR(100) NOT NULL REFERENCES equipment (machine_id),
    sequence_number BIGINT NOT NULL CHECK (sequence_number >= 0),
    measured_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL,
    measurements JSONB NOT NULL,
    CONSTRAINT measurement_batch_has_metrics CHECK (
        jsonb_typeof(measurements) = 'object' AND measurements <> '{}'::jsonb
    ),
    CONSTRAINT measurement_batch_machine_sequence_unique UNIQUE (machine_id, sequence_number)
);

CREATE INDEX measurement_batches_machine_measured_at_idx
    ON measurement_batches (machine_id, measured_at DESC);
