package com.werkmonitor.incident.persistence;

public record AlertRecord(
        String machineId,
        String machineDisplayName,
        IncidentRecord incident
) {
}
