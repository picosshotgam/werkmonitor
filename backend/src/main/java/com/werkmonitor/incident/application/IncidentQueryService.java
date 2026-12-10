package com.werkmonitor.incident.application;

import com.werkmonitor.incident.api.AlertResponse;
import com.werkmonitor.incident.api.IncidentEventResponse;
import com.werkmonitor.incident.api.IncidentResponse;
import com.werkmonitor.incident.api.IncidentRuleResponse;
import com.werkmonitor.incident.persistence.AlertRecord;
import com.werkmonitor.incident.persistence.IncidentRecord;
import com.werkmonitor.incident.persistence.IncidentRepository;
import com.werkmonitor.incident.persistence.IncidentRule;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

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

    @Transactional(readOnly = true)
    public AlertPage listAlerts(String status, int limit, int offset) {
        if (offset < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Offset must not be negative.");
        }
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Limit must be between 1 and " + MAX_LIMIT + "."
            );
        }

        IncidentRepository.AlertFilter filter;
        try {
            filter = IncidentRepository.AlertFilter.valueOf(status.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Status must be ACTIVE, OPEN or ALL.");
        }

        List<AlertResponse> alerts = incidentRepository.findRecentAlerts(filter, limit, offset).stream()
                .map(IncidentQueryService::toAlertResponse)
                .toList();
        return new AlertPage(alerts, incidentRepository.countAlerts(filter));
    }

    /** One page of alerts and how many match in total. */
    public record AlertPage(List<AlertResponse> alerts, long total) {
    }

    @Transactional(readOnly = true)
    public List<IncidentEventResponse> listEvents(UUID incidentId) {
        if (!incidentRepository.incidentExists(incidentId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Incident not found.");
        }
        return incidentRepository.findEvents(incidentId).stream()
                .map(event -> new IncidentEventResponse(
                        event.id(),
                        event.eventType(),
                        event.occurredAt(),
                        event.recordedAt(),
                        event.actor(),
                        event.value(),
                        event.comment()
                ))
                .toList();
    }

    static AlertResponse toAlertResponse(AlertRecord alert) {
        IncidentRecord incident = alert.incident();
        return new AlertResponse(
                incident.id(),
                alert.machineId(),
                alert.machineDisplayName(),
                incident.ruleName(),
                incident.metricKey(),
                incident.operator(),
                incident.referenceMetricKey(),
                incident.matchValue(),
                incident.thresholdValue(),
                incident.unit(),
                incident.severity(),
                incident.status(),
                incident.triggerValue(),
                incident.latestValue(),
                incident.peakValue(),
                incident.conditionStartedAt(),
                incident.openedAt(),
                incident.updatedAt(),
                incident.resolvedAt(),
                incident.acknowledgedAt(),
                incident.acknowledgedBy(),
                incident.acknowledgementComment(),
                incident.notificationLevel()
        );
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
                rule.referenceMetricKey(),
                rule.matchValue(),
                rule.thresholdValue(),
                rule.unit(),
                rule.severity(),
                rule.alarmDelaySeconds(),
                rule.clearDelaySeconds(),
                rule.deadband(),
                rule.conditionMetricKey(),
                rule.conditionOperator(),
                rule.conditionValue()
        );
    }

    private IncidentResponse toResponse(IncidentRecord incident) {
        return new IncidentResponse(
                incident.id(),
                incident.ruleName(),
                incident.metricKey(),
                incident.operator(),
                incident.referenceMetricKey(),
                incident.matchValue(),
                incident.thresholdValue(),
                incident.unit(),
                incident.severity(),
                incident.status(),
                incident.triggerValue(),
                incident.latestValue(),
                incident.peakValue(),
                incident.conditionStartedAt(),
                incident.openedAt(),
                incident.updatedAt(),
                incident.resolvedAt(),
                incident.acknowledgedAt(),
                incident.acknowledgedBy(),
                incident.acknowledgementComment(),
                incident.notificationLevel()
        );
    }
}
