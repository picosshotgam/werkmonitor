package com.werkmonitor.equipment.api;

import com.werkmonitor.equipment.application.EquipmentService;
import com.werkmonitor.equipment.api.EquipmentOverviewResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/equipment")
public class EquipmentController {

    private final EquipmentService equipmentService;

    public EquipmentController(EquipmentService equipmentService) {
        this.equipmentService = equipmentService;
    }

    @GetMapping
    public List<EquipmentResponse> listEquipment() {
        return equipmentService.listEquipment();
    }

    @GetMapping("/overview")
    public List<EquipmentOverviewResponse> equipmentOverview() {
        return equipmentService.getOverview();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public EquipmentResponse registerEquipment(
            @Valid @RequestBody EquipmentRegistrationRequest request
    ) {
        return equipmentService.register(request);
    }
}
