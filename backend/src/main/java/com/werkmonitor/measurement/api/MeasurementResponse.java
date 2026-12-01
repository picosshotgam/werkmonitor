package com.werkmonitor.measurement.api;

import tools.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.UUID;

public record MeasurementResponse(
        UUID id,
        String machineId,
        long sequenceNumber,
        Instant measuredAt,
        Instant receivedAt,
        JsonNode measurements
) {
}
