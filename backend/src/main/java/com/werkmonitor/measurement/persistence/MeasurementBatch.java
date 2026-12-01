package com.werkmonitor.measurement.persistence;

import java.time.Instant;
import java.util.UUID;

public record MeasurementBatch(
        UUID id,
        String machineId,
        long sequenceNumber,
        Instant measuredAt,
        Instant receivedAt,
        String measurementsJson
) {
}
