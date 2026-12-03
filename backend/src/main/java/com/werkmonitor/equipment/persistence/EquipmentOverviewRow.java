package com.werkmonitor.equipment.persistence;

import java.time.Instant;
import java.util.UUID;

public record EquipmentOverviewRow(
        String machineId,
        String displayName,
        String equipmentType,
        UUID measurementId,
        Long sequenceNumber,
        Instant measuredAt,
        Instant receivedAt,
        String measurementsJson,
        long activeIncidentCount
) {
}
