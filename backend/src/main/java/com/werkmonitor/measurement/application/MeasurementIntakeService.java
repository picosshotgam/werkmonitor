package com.werkmonitor.measurement.application;

import com.werkmonitor.measurement.api.MeasurementIntakeResponse;
import com.werkmonitor.measurement.api.MeasurementRequest;
import com.werkmonitor.measurement.api.MeasurementRequest.MetricValue;
import com.werkmonitor.measurement.persistence.MeasurementRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.UUID;

@Service
public class MeasurementIntakeService {

    private final MeasurementRepository measurementRepository;
    private final ObjectMapper objectMapper;

    public MeasurementIntakeService(
            MeasurementRepository measurementRepository,
            ObjectMapper objectMapper
    ) {
        this.measurementRepository = measurementRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public MeasurementIntakeResponse receive(String machineId, MeasurementRequest request) {
        boolean hasNonScalarValue = request.measurements().values().stream()
                .map(MetricValue::value)
                .anyMatch(value -> !(value instanceof String
                        || value instanceof Number
                        || value instanceof Boolean));

        if (hasNonScalarValue) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Measurement values must be JSON scalars."
            );
        }

        if (!measurementRepository.machineExists(machineId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Machine is not registered.");
        }

        String measurementsJson;
        try {
            measurementsJson = objectMapper.writeValueAsString(request.measurements());
        } catch (JacksonException exception) {
            throw new IllegalArgumentException("Could not encode the measurements.", exception);
        }

        UUID measurementId = UUID.randomUUID();
        Instant receivedAt = Instant.now();
        boolean inserted = measurementRepository.insert(
                measurementId,
                machineId,
                request,
                receivedAt,
                measurementsJson
        );

        if (!inserted) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "This machine sequence number has already been received."
            );
        }

        return new MeasurementIntakeResponse(
                measurementId,
                machineId,
                "STORED",
                receivedAt,
                request.measurements().size(),
                true
        );
    }
}
