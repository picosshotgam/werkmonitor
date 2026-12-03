package com.werkmonitor.equipment.application;

import com.werkmonitor.equipment.api.EquipmentRegistrationRequest;
import com.werkmonitor.equipment.api.EquipmentResponse;
import com.werkmonitor.equipment.api.EquipmentOverviewResponse;
import com.werkmonitor.measurement.api.MeasurementResponse;
import com.werkmonitor.equipment.persistence.EquipmentRepository;
import com.werkmonitor.equipment.persistence.EquipmentOverviewRow;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@Service
public class EquipmentService {

    private final EquipmentRepository equipmentRepository;
    private final ObjectMapper objectMapper;

    public EquipmentService(EquipmentRepository equipmentRepository, ObjectMapper objectMapper) {
        this.equipmentRepository = equipmentRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public EquipmentResponse register(EquipmentRegistrationRequest request) {
        boolean inserted = equipmentRepository.insert(request);
        if (!inserted) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "An equipment item with this machine ID is already registered."
            );
        }

        return new EquipmentResponse(
                request.machineId(),
                request.displayName(),
                request.equipmentType()
        );
    }

    @Transactional(readOnly = true)
    public List<EquipmentResponse> listEquipment() {
        return equipmentRepository.findAll();
    }

    @Transactional(readOnly = true)
    public List<EquipmentOverviewResponse> getOverview() {
        return equipmentRepository.findOverview().stream().map(this::toOverviewResponse).toList();
    }

    private EquipmentOverviewResponse toOverviewResponse(EquipmentOverviewRow row) {
        MeasurementResponse latestReading = null;
        if (row.measurementId() != null) {
            try {
                latestReading = new MeasurementResponse(
                        row.measurementId(),
                        row.machineId(),
                        row.sequenceNumber(),
                        row.measuredAt(),
                        row.receivedAt(),
                        objectMapper.readTree(row.measurementsJson())
                );
            } catch (JacksonException exception) {
                throw new IllegalStateException("Stored measurements could not be decoded.", exception);
            }
        }

        return new EquipmentOverviewResponse(
                row.machineId(),
                row.displayName(),
                row.equipmentType(),
                latestReading,
                row.activeIncidentCount()
        );
    }
}
