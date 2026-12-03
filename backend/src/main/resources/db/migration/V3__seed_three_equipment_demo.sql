INSERT INTO equipment (machine_id, display_name, equipment_type)
VALUES
    ('ULT-001', 'Demo ultra-low temperature freezer', 'ULT_FREEZER'),
    ('NICU-001', 'Demo neonatal incubator', 'NEONATAL_INCUBATOR')
ON CONFLICT (machine_id) DO NOTHING;

INSERT INTO incident_rules (
    id, machine_id, name, metric_key, comparison_operator, threshold_value, unit, severity
)
VALUES
    ('f536a0f1-750e-4a62-a0dc-b8ef72555101', 'ULT-001', 'Demo freezer warm excursion',
     'chamberTemperature', 'GREATER_THAN', -70, '°C', 'WARNING'),
    ('f536a0f1-750e-4a62-a0dc-b8ef72555102', 'ULT-001', 'Demo freezer low-temperature excursion',
     'chamberTemperature', 'LESS_THAN', -90, '°C', 'WARNING'),
    ('f536a0f1-750e-4a62-a0dc-b8ef72555103', 'NICU-001', 'Demo incubator high air temperature',
     'airTemperature', 'GREATER_THAN', 38, '°C', 'WARNING'),
    ('f536a0f1-750e-4a62-a0dc-b8ef72555104', 'NICU-001', 'Demo incubator low air temperature',
     'airTemperature', 'LESS_THAN', 35.5, '°C', 'WARNING')
ON CONFLICT (machine_id, name) DO NOTHING;
