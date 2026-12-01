package com.werkmonitor.equipment.api;

public record EquipmentResponse(
        String machineId,
        String displayName,
        String equipmentType
) {
}
