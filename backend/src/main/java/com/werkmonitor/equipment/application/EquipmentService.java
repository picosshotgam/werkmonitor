package com.werkmonitor.equipment.application;

import com.werkmonitor.equipment.api.EquipmentRegistrationRequest;
import com.werkmonitor.equipment.api.EquipmentResponse;
import com.werkmonitor.equipment.persistence.EquipmentRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
public class EquipmentService {

    private final EquipmentRepository equipmentRepository;

    public EquipmentService(EquipmentRepository equipmentRepository) {
        this.equipmentRepository = equipmentRepository;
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
}
