package com.werkmonitor.incident.api;

import java.util.UUID;

/**
 * @param referenceMetricKey for DEVIATES_FROM: the metric the value is compared with, e.g. the setpoint
 * @param matchValue         for EQUALS: the text that triggers the alarm, e.g. BATTERY or OPEN
 * @param conditionMetricKey the rule applies only while this metric meets the condition
 *                           (e.g. controlMode = AIR, setpointTemperature < 37); null when it always applies
 * @param conditionOperator  EQUALS, LESS_THAN or AT_LEAST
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
        String conditionOperator,
        String conditionValue
) {
}
