package com.werkmonitor.measurement.application;

import com.werkmonitor.measurement.api.MeasurementResponse;

public record MeasurementStoredEvent(MeasurementResponse measurement) {
}
