package com.werkmonitor.incident.application;

import com.werkmonitor.incident.persistence.IncidentRepository;
import com.werkmonitor.incident.persistence.IncidentRule;
import com.werkmonitor.measurement.api.MeasurementRequest.MetricValue;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Checks each reading against the machine's rules.
 *
 * <p>An incident opens only after the value has stayed outside the limit for the rule's alarm delay,
 * and resolves only after the value has stayed back in range, past the dead band, for the clear delay.
 * This keeps short disturbances (a door opening, noise around the limit) from opening and closing
 * incidents every few seconds. Times come from the readings' {@code measuredAt}, not the server clock.
 */
@Service
public class IncidentDetectionService {

    static final String SYSTEM_ACTOR = "system";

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

            Optional<UUID> activeIncidentId = incidentRepository.findActiveIncidentId(rule.id());
            if (activeIncidentId.isPresent()) {
                evaluateActive(rule, activeIncidentId.orElseThrow(), value, measuredAt);
            } else {
                evaluateNormal(rule, value, measuredAt);
            }
        }
    }

    /** No incident is open: start, continue or cancel the alarm delay. */
    private void evaluateNormal(IncidentRule rule, double value, Instant measuredAt) {
        if (!isBreached(rule, value)) {
            incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
            return;
        }

        Instant breachSince = rule.pendingBreachSince() != null ? rule.pendingBreachSince() : measuredAt;
        double breachValue = rule.pendingBreachValue() != null ? rule.pendingBreachValue() : value;

        if (!hasLasted(breachSince, measuredAt, rule.alarmDelaySeconds())) {
            incidentRepository.updateRuleState(rule.id(), measuredAt, breachSince, breachValue, null);
            return;
        }

        UUID incidentId = UUID.randomUUID();
        double peakValue = isHigherWorse(rule) ? Math.max(breachValue, value) : Math.min(breachValue, value);
        incidentRepository.openIncident(incidentId, rule.id(), breachValue, peakValue, value, breachSince, measuredAt);
        incidentRepository.insertEvent(incidentId, "OPENED", measuredAt, SYSTEM_ACTOR, value, openedComment(rule, breachSince, measuredAt));
        incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
    }

    /** An incident is open: keep it open, or start, continue or cancel the clear delay. */
    private void evaluateActive(IncidentRule rule, UUID incidentId, double value, Instant measuredAt) {
        if (!isClear(rule, value)) {
            incidentRepository.updateActiveIncident(incidentId, value, measuredAt, isHigherWorse(rule));
            incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
            return;
        }

        Instant clearSince = rule.pendingClearSince() != null ? rule.pendingClearSince() : measuredAt;
        if (!hasLasted(clearSince, measuredAt, rule.clearDelaySeconds())) {
            incidentRepository.updateActiveIncident(incidentId, value, measuredAt, isHigherWorse(rule));
            incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, clearSince);
            return;
        }

        incidentRepository.resolveIncident(incidentId, value, measuredAt);
        incidentRepository.insertEvent(incidentId, "RESOLVED", measuredAt, SYSTEM_ACTOR, value, null);
        incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
    }

    private static boolean hasLasted(Instant since, Instant now, int seconds) {
        return !Duration.between(since, now).minusSeconds(seconds).isNegative();
    }

    private static String openedComment(IncidentRule rule, Instant breachSince, Instant openedAt) {
        if (rule.alarmDelaySeconds() == 0) {
            return null;
        }
        long seconds = Duration.between(breachSince, openedAt).toSeconds();
        return "Outside the limit for " + seconds + " s (alarm delay " + rule.alarmDelaySeconds() + " s).";
    }

    private static boolean isHigherWorse(IncidentRule rule) {
        return switch (rule.operator()) {
            case "GREATER_THAN" -> true;
            case "LESS_THAN" -> false;
            default -> throw unsupported(rule);
        };
    }

    private static boolean isBreached(IncidentRule rule, double value) {
        return isHigherWorse(rule) ? value > rule.thresholdValue() : value < rule.thresholdValue();
    }

    /** Back in range only once the value is past the limit by the dead band, e.g. at or below 5.3 °C for "> 5.5 °C". */
    private static boolean isClear(IncidentRule rule, double value) {
        return isHigherWorse(rule)
                ? value <= rule.thresholdValue() - rule.deadband()
                : value >= rule.thresholdValue() + rule.deadband();
    }

    private static IllegalStateException unsupported(IncidentRule rule) {
        return new IllegalStateException("Unsupported incident comparison operator: " + rule.operator());
    }
}
