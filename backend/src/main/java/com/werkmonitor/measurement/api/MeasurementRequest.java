package com.werkmonitor.measurement.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

import java.time.Instant;
import java.util.Map;

public record MeasurementRequest(
        @NotNull @PositiveOrZero Long sequenceNumber,
        @NotNull Instant measuredAt,
        @NotEmpty Map<@NotBlank String, @NotNull @Valid MetricValue> measurements
) {
    public record MetricValue(
            @NotNull Object value,
            String unit
    ) {
    }
}
