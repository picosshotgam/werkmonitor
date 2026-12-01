package com.werkmonitor.measurement.application;

import com.werkmonitor.measurement.api.MeasurementResponse;
import com.werkmonitor.measurement.persistence.MeasurementBatch;
import com.werkmonitor.measurement.persistence.MeasurementRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

@Service
public class MeasurementQueryService {

    private static final int MAX_LIMIT = 200;

    private final MeasurementRepository measurementRepository;
    private final ObjectMapper objectMapper;

    public MeasurementQueryService(
            MeasurementRepository measurementRepository,
            ObjectMapper objectMapper
    ) {
        this.measurementRepository = measurementRepository;
        this.objectMapper = objectMapper;
    }

    public List<MeasurementResponse> findRecent(String machineId, int limit) {
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Limit must be between 1 and " + MAX_LIMIT + "."
            );
        }

        if (!measurementRepository.machineExists(machineId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Machine is not registered.");
        }

        return measurementRepository.findRecentByMachineId(machineId, limit).stream()
                .map(this::toResponse)
                .toList();
    }

    private MeasurementResponse toResponse(MeasurementBatch batch) {
        try {
            return new MeasurementResponse(
                    batch.id(),
                    batch.machineId(),
                    batch.sequenceNumber(),
                    batch.measuredAt(),
                    batch.receivedAt(),
                    objectMapper.readTree(batch.measurementsJson())
            );
        } catch (JacksonException exception) {
            throw new IllegalStateException("Stored measurements could not be decoded.", exception);
        }
    }
}
