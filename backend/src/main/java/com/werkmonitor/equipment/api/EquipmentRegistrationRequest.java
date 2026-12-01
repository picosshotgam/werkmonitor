package com.werkmonitor.equipment.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record EquipmentRegistrationRequest(
        @NotBlank @Size(max = 100) String machineId,
        @NotBlank @Size(max = 150) String displayName,
        @NotBlank @Size(max = 80) String equipmentType
) {
}
