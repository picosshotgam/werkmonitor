package com.werkmonitor.incident.persistence;

import java.time.Instant;
import java.util.UUID;

/** One entry of an incident's append-only audit trail. */
public record IncidentEventRecord(
        UUID id,
        UUID incidentId,
        String eventType,
        Instant occurredAt,
        Instant recordedAt,
        String actor,
        Double value,
        String comment
) {
}
