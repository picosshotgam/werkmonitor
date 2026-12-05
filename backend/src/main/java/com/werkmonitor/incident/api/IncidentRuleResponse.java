package com.werkmonitor.incident.api;

import java.util.UUID;

public record IncidentRuleResponse(
        UUID id,
        String name,
        String metricKey,
        String operator,
        double thresholdValue,
        String unit,
        String severity,
        int alarmDelaySeconds,
        int clearDelaySeconds,
        double deadband
) {
}
