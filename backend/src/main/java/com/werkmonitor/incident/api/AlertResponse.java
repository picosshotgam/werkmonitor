package com.werkmonitor.incident.api;

import java.time.Instant;
import java.util.UUID;

/**
 * An incident together with the machine it belongs to, for cross-machine alert lists.
 *
 * @param conditionStartedAt first reading outside the limit (before the alarm delay)
 * @param openedAt           when the alarm delay had passed and the incident opened
 * @param peakValue          worst value while the incident was active
 * @param notificationLevel  0 not yet notified, 1 first contacts notified, 2 escalated
 */
public record AlertResponse(
        UUID id,
        String machineId,
        String machineDisplayName,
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
