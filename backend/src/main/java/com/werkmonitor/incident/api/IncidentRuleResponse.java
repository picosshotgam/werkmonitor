package com.werkmonitor.incident.api;

import java.util.UUID;

/**
 * @param referenceMetricKey for DEVIATES_FROM: the metric the value is compared with, e.g. the setpoint
 * @param matchValue         for EQUALS: the text that triggers the alarm, e.g. BATTERY or OPEN
 * @param conditionMetricKey the rule applies only while this metric equals {@code conditionValue}
 *                           (e.g. controlMode = AIR); null when it always applies
 */
public record IncidentRuleResponse(
        UUID id,
        String name,
        String metricKey,
        String operator,
        String referenceMetricKey,
        String matchValue,
        double thresholdValue,
        String unit,
        String severity,
        int alarmDelaySeconds,
        int clearDelaySeconds,
        double deadband,
        String conditionMetricKey,
        String conditionValue
) {
}
