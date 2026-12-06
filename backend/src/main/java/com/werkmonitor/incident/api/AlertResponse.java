package com.werkmonitor.incident.api;

import java.time.Instant;
import java.util.UUID;

/**
 * An incident together with the machine it belongs to, for cross-machine alert lists.
 *
 * @param conditionStartedAt first reading outside the limit (before the alarm delay)
 * @param openedAt           when the alarm delay had passed and the incident opened
 * @param peakValue          worst value while the incident was active
 */
public record AlertResponse(
        UUID id,
        String machineId,
        String machineDisplayName,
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
