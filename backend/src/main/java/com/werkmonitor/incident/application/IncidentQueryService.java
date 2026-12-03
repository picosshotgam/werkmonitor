package com.werkmonitor.incident.application;

import com.werkmonitor.incident.api.IncidentResponse;
import com.werkmonitor.incident.api.IncidentRuleResponse;
import com.werkmonitor.incident.persistence.IncidentRecord;
import com.werkmonitor.incident.persistence.IncidentRepository;
import com.werkmonitor.incident.persistence.IncidentRule;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
public class IncidentQueryService {

    private static final int MAX_LIMIT = 50;

    private final IncidentRepository incidentRepository;

    public IncidentQueryService(IncidentRepository incidentRepository) {
        this.incidentRepository = incidentRepository;
    }

    @Transactional(readOnly = true)
    public List<IncidentRuleResponse> listEnabledRules(String machineId) {
        requireRegisteredMachine(machineId);
        return incidentRepository.findEnabledRulesByMachineId(machineId).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<IncidentResponse> listRecentIncidents(String machineId, int limit) {
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Limit must be between 1 and " + MAX_LIMIT + "."
            );
        }

        requireRegisteredMachine(machineId);
        return incidentRepository.findRecentByMachineId(machineId, limit).stream()
                .map(this::toResponse)
                .toList();
    }

    private void requireRegisteredMachine(String machineId) {
        if (!incidentRepository.machineExists(machineId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Machine is not registered.");
        }
    }

    private IncidentRuleResponse toResponse(IncidentRule rule) {
        return new IncidentRuleResponse(
                rule.id(),
                rule.name(),
                rule.metricKey(),
                rule.operator(),
                rule.thresholdValue(),
                rule.unit(),
                rule.severity()
        );
    }

    private IncidentResponse toResponse(IncidentRecord incident) {
        return new IncidentResponse(
                incident.id(),
                incident.ruleName(),
                incident.metricKey(),
                incident.operator(),
                incident.thresholdValue(),
                incident.unit(),
                incident.severity(),
                incident.status(),
                incident.triggerValue(),
                incident.latestValue(),
                incident.openedAt(),
                incident.updatedAt(),
                incident.resolvedAt()
        );
    }
}
