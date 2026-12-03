package com.werkmonitor.measurement.api;

public record LiveMeasurementEvent(
        MeasurementResponse measurement,
        long activeIncidentCount
) {
}
