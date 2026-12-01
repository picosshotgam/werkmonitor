package com.werkmonitor.measurement.api;

import java.time.Instant;
import java.util.UUID;

public record MeasurementIntakeResponse(
        UUID measurementId,
        String machineId,
        String status,
        Instant receivedAt,
        int measurementCount,
        boolean persisted
) {
}
