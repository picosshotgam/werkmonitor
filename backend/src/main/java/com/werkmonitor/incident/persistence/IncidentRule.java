package com.werkmonitor.incident.persistence;

import java.time.Instant;
import java.util.UUID;

public record IncidentRule(
        UUID id,
        String machineId,
        String name,
        String metricKey,
        String operator,
        double thresholdValue,
        String unit,
        String severity,
        Instant lastEvaluatedAt
) {
}
