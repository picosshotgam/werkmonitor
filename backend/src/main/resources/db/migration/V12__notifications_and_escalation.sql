-- Notifications and escalation. A background worker notifies the level 1 contacts when an incident
-- opens, and escalates to level 2 when it is still active and not acknowledged after the
-- escalation delay. Each notification and escalation is written to the incident's audit trail.

-- 0 = not notified yet, 1 = level 1 contacts notified, 2 = escalated to level 2.
ALTER TABLE incidents
    ADD COLUMN notification_level SMALLINT NOT NULL DEFAULT 0
        CHECK (notification_level BETWEEN 0 AND 2);

-- Incidents from before this migration count as handled, so the worker does not notify and
-- escalate every old alert at once on its first run.
UPDATE incidents SET notification_level = 2;

CREATE INDEX incidents_notification_idx ON incidents (notification_level, status, opened_at)
    WHERE notification_level < 2;

ALTER TABLE incident_events DROP CONSTRAINT incident_events_event_type_check;
ALTER TABLE incident_events ADD CONSTRAINT incident_events_event_type_check CHECK (
    event_type IN ('OPENED', 'ACKNOWLEDGED', 'RESOLVED', 'NOTIFIED', 'ESCALATED')
);

-- Who is told, at which level, over which channel. LOG writes to the backend log; WEBHOOK posts
-- JSON to the address (e.g. a pager, Teams or SMS gateway). Demo contacts only.
CREATE TABLE notification_contacts (
    id UUID PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    escalation_level SMALLINT NOT NULL CHECK (escalation_level IN (1, 2)),
    channel VARCHAR(20) NOT NULL CHECK (channel IN ('LOG', 'WEBHOOK')),
    address VARCHAR(500),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT notification_contacts_address_check CHECK (channel <> 'WEBHOOK' OR address IS NOT NULL)
);

INSERT INTO notification_contacts (id, name, escalation_level, channel, address, enabled)
VALUES
    ('9e4f1a20-3c5b-4d7e-8f90-1a2b3c4d5e01', 'Ward staff on duty (demo)', 1, 'LOG', NULL, TRUE),
    ('9e4f1a20-3c5b-4d7e-8f90-1a2b3c4d5e02', 'Technician on call (demo)', 2, 'LOG', NULL, TRUE),
    -- Example webhook to a local test listener; disabled until someone sets a real address.
    ('9e4f1a20-3c5b-4d7e-8f90-1a2b3c4d5e03', 'Alarm webhook (demo)', 1, 'WEBHOOK',
     'http://127.0.0.1:9099/werkmonitor-alarm', FALSE);
