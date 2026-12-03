package com.werkmonitor.incident.api;

import java.time.Instant;
import java.util.UUID;

public record IncidentResponse(
        UUID id,
        String ruleName,
        String metricKey,
        String operator,
        double thresholdValue,
        String unit,
        String severity,
        String status,
        double triggerValue,
        double latestValue,
        Instant openedAt,
        Instant updatedAt,
        Instant resolvedAt
) {
}
