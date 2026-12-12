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
 * @param referenceMetricKey the metric compared with, e.g. setpointTemperature, or null: the rule
 *                           then checks value minus reference (DEVIATES_FROM: against ± threshold;
 *                           GREATER_THAN / LESS_THAN: e.g. more than +1.5 or less than -3.0)
 * @param matchValue         for EQUALS: the value that triggers, e.g. BATTERY; the alarm delay then
 *                           means "in this state for longer than" (e.g. door OPEN for 60 s)
 * @param conditionMetricKey the rule applies only while this metric meets the condition, or null
 * @param conditionOperator  EQUALS (text, e.g. controlMode = AIR), LESS_THAN or AT_LEAST (number,
 *                           e.g. setpointTemperature below 37)
 */
public record IncidentRule(
        UUID id,
        String machineId,
        String name,
        String metricKey,
        String operator,
        String referenceMetricKey,
        String matchValue,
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
        String conditionOperator,
        String conditionValue
) {
    /** Which way a value is worse, for an incident's worst ("peak") value. */
    public enum Worse { HIGHER, LOWER, FURTHER_FROM_ZERO, MATCH }

    public Worse worse() {
        return switch (operator) {
            case "GREATER_THAN" -> Worse.HIGHER;
            case "LESS_THAN" -> Worse.LOWER;
            case "DEVIATES_FROM" -> Worse.FURTHER_FROM_ZERO;
            // NO_DATA: the value is the time since the last reading; longer is worse.
            case "NO_DATA" -> Worse.HIGHER;
            case "EQUALS", "NOT_EQUALS" -> Worse.MATCH;
            default -> throw new IllegalStateException("Unsupported incident comparison operator: " + operator);
        };
    }

    /**
     * For EQUALS and NOT_EQUALS: whether this text is the alarm state. EQUALS alarms on the match
     * value (powerSource BATTERY), NOT_EQUALS on anything else (deviceFault other than NONE).
     */
    public boolean isNoData() {
        return "NO_DATA".equals(operator);
    }

    public boolean isAlarmState(String value) {
        return "NOT_EQUALS".equals(operator) != matchValue.equals(value);
    }
}
