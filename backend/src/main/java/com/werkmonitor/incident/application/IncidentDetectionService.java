package com.werkmonitor.incident.application;

import com.werkmonitor.incident.persistence.IncidentRepository;
import com.werkmonitor.incident.persistence.IncidentRule;
import com.werkmonitor.measurement.api.MeasurementRequest.MetricValue;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Service
public class IncidentDetectionService {

    private final IncidentRepository incidentRepository;

    public IncidentDetectionService(IncidentRepository incidentRepository) {
        this.incidentRepository = incidentRepository;
    }

    public void evaluate(
            String machineId,
            Instant measuredAt,
            Map<String, MetricValue> measurements
    ) {
        for (IncidentRule rule : incidentRepository.findEnabledRulesByMachineIdForUpdate(machineId)) {
            MetricValue metric = measurements.get(rule.metricKey());
            if (metric == null
                    || !(metric.value() instanceof Number number)
                    || (rule.unit() != null && !rule.unit().equals(metric.unit()))) {
                continue;
            }

            double value = number.doubleValue();
            if (!Double.isFinite(value)) {
                continue;
            }

            if (rule.lastEvaluatedAt() != null && !measuredAt.isAfter(rule.lastEvaluatedAt())) {
                continue;
            }

            boolean breached = isBreached(rule, value);
            var activeIncidentId = incidentRepository.findActiveIncidentId(rule.id());

            if (breached) {
                if (activeIncidentId.isPresent()) {
                    incidentRepository.updateActiveIncident(activeIncidentId.orElseThrow(), value, measuredAt);
                } else {
                    incidentRepository.openIncident(UUID.randomUUID(), rule.id(), value, measuredAt);
                }
            } else if (activeIncidentId.isPresent()) {
                incidentRepository.resolveIncident(activeIncidentId.orElseThrow(), value, measuredAt);
            }

            incidentRepository.markRuleEvaluated(rule.id(), measuredAt);
        }
    }

    private boolean isBreached(IncidentRule rule, double value) {
        return switch (rule.operator()) {
            case "GREATER_THAN" -> value > rule.thresholdValue();
            case "LESS_THAN" -> value < rule.thresholdValue();
            default -> throw new IllegalStateException(
                    "Unsupported incident comparison operator: " + rule.operator()
            );
        };
    }
}
