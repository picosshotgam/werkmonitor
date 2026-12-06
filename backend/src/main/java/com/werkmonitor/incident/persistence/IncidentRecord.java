package com.werkmonitor.incident.persistence;

import java.time.Instant;
import java.util.UUID;

public record IncidentRecord(
        UUID id,
        String ruleName,
        String metricKey,
        String operator,
        String referenceMetricKey,
        double thresholdValue,
        String unit,
        String severity,
        String status,
        double triggerValue,
        double latestValue,
        double peakValue,
        Instant conditionStartedAt,
        Instant openedAt,
        Instant updatedAt,
        Instant resolvedAt,
        Instant acknowledgedAt,
        String acknowledgedBy,
        String acknowledgementComment
) {
}
