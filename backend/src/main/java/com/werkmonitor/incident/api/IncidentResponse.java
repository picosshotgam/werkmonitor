package com.werkmonitor.incident.api;

import java.time.Instant;
import java.util.UUID;

public record IncidentResponse(
        UUID id,
        String ruleName,
        String metricKey,
        String operator,
        String referenceMetricKey,
        String matchValue,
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
        String acknowledgementComment,
        int notificationLevel
) {
}
