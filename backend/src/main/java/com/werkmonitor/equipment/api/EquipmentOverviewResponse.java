package com.werkmonitor.equipment.api;

import com.werkmonitor.measurement.api.MeasurementResponse;

public record EquipmentOverviewResponse(
        String machineId,
        String displayName,
        String equipmentType,
        MeasurementResponse latestReading,
        long activeIncidentCount
) {
}
