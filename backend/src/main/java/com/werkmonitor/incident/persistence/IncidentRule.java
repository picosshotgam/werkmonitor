package com.werkmonitor.incident.persistence;

import java.time.Instant;
import java.util.UUID;

/**
 * An alarm rule and its pending delay state.
 *
 * @param alarmDelaySeconds  how long the value must stay outside the limit before an incident opens
 * @param clearDelaySeconds  how long the value must stay back in range before the incident resolves
 * @param deadband           how far back inside the limit the value must go to count as back in range
 * @param pendingBreachSince first reading outside the limit while the alarm delay runs, or null
 * @param pendingClearSince  first reading back in range while the clear delay runs, or null
 * @param referenceMetricKey for DEVIATES_FROM: the metric compared with, e.g. setpointTemperature;
 *                           the rule then checks value minus reference against ± thresholdValue
 * @param conditionMetricKey the rule applies only while this metric equals conditionValue, or null
 */
public record IncidentRule(
        UUID id,
        String machineId,
        String name,
        String metricKey,
        String operator,
        String referenceMetricKey,
        double thresholdValue,
        String unit,
        String severity,
        Instant lastEvaluatedAt,
        int alarmDelaySeconds,
        int clearDelaySeconds,
        double deadband,
        Instant pendingBreachSince,
        Double pendingBreachValue,
        Instant pendingClearSince,
        String conditionMetricKey,
        String conditionValue
) {
    /** Which way a value is worse, for an incident's worst ("peak") value. */
    public enum Worse { HIGHER, LOWER, FURTHER_FROM_ZERO }

    public Worse worse() {
        return switch (operator) {
            case "GREATER_THAN" -> Worse.HIGHER;
            case "LESS_THAN" -> Worse.LOWER;
            case "DEVIATES_FROM" -> Worse.FURTHER_FROM_ZERO;
            default -> throw new IllegalStateException("Unsupported incident comparison operator: " + operator);
        };
    }
}
