package com.werkmonitor.incident.api;

import java.time.Instant;
import java.util.UUID;

/** One entry of an incident's audit trail: OPENED, ACKNOWLEDGED or RESOLVED. */
public record IncidentEventResponse(
        UUID id,
        String eventType,
        Instant occurredAt,
        Instant recordedAt,
        String actor,
        Double value,
        String comment
) {
}
