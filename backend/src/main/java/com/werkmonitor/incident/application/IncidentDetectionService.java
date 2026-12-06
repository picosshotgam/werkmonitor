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
 * incidents every few seconds. A rule can also compare a value with another metric (deviation from
 * the setpoint) and can apply only in one operating mode (e.g. incubator air or skin control).
 * Times come from the readings' {@code measuredAt}, not the server clock.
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
            Double value = ruleValue(rule, measurements);
            if (value == null) {
                continue;
            }

            if (rule.lastEvaluatedAt() != null && !measuredAt.isAfter(rule.lastEvaluatedAt())) {
                continue;
            }

            // A rule for another mode (e.g. the skin rule while the incubator controls on air) does not
            // apply: it counts as back in range, so a pending alarm is cancelled and an open one resolves.
            Boolean applies = conditionMet(rule, measurements);
            if (applies == null) {
                continue;
            }

            Optional<UUID> activeIncidentId = incidentRepository.findActiveIncidentId(rule.id());
            if (activeIncidentId.isPresent()) {
                evaluateActive(rule, activeIncidentId.orElseThrow(), value, applies, measuredAt);
            } else {
                evaluateNormal(rule, value, applies, measuredAt);
            }
        }
    }

    /**
     * The value the rule checks: the metric itself, or for DEVIATES_FROM the metric minus its
     * reference (e.g. air temperature minus setpoint). Null when a value is missing or not a number.
     */
    private static Double ruleValue(IncidentRule rule, Map<String, MetricValue> measurements) {
        Double value = number(measurements.get(rule.metricKey()), rule.unit());
        if (value == null || rule.referenceMetricKey() == null) {
            return value;
        }
        Double reference = number(measurements.get(rule.referenceMetricKey()), rule.unit());
        // Rounded so that 38.56 - 36.8 is stored as 1.76, not 1.7600000000000051.
        return reference == null ? null : Math.round((value - reference) * 1e6) / 1e6;
    }

    private static Double number(MetricValue metric, String unit) {
        if (metric == null
                || !(metric.value() instanceof Number number)
                || (unit != null && !unit.equals(metric.unit()))) {
            return null;
        }
        double value = number.doubleValue();
        return Double.isFinite(value) ? value : null;
    }

    /** True when the rule's condition holds or it has none; null when the condition metric is missing. */
    private static Boolean conditionMet(IncidentRule rule, Map<String, MetricValue> measurements) {
        if (rule.conditionMetricKey() == null) {
            return true;
        }
        MetricValue metric = measurements.get(rule.conditionMetricKey());
        if (metric == null || metric.value() == null) {
            return null;
        }
        return rule.conditionValue().equals(String.valueOf(metric.value()));
    }

    /** No incident is open: start, continue or cancel the alarm delay. */
    private void evaluateNormal(IncidentRule rule, double value, boolean applies, Instant measuredAt) {
        if (!applies || !isBreached(rule, value)) {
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
        double peakValue = worst(rule, breachValue, value);
        incidentRepository.openIncident(incidentId, rule.id(), breachValue, peakValue, value, breachSince, measuredAt);
        incidentRepository.insertEvent(incidentId, "OPENED", measuredAt, SYSTEM_ACTOR, value, openedComment(rule, breachSince, measuredAt));
        incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
    }

    /** An incident is open: keep it open, or start, continue or cancel the clear delay. */
    private void evaluateActive(IncidentRule rule, UUID incidentId, double value, boolean applies, Instant measuredAt) {
        if (applies && !isClear(rule, value)) {
            incidentRepository.updateActiveIncident(incidentId, value, measuredAt, rule.worse());
            incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
            return;
        }

        Instant clearSince = rule.pendingClearSince() != null ? rule.pendingClearSince() : measuredAt;
        if (!hasLasted(clearSince, measuredAt, rule.clearDelaySeconds())) {
            incidentRepository.updateActiveIncident(incidentId, value, measuredAt, rule.worse());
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

    private static double worst(IncidentRule rule, double first, double second) {
        return switch (rule.worse()) {
            case HIGHER -> Math.max(first, second);
            case LOWER -> Math.min(first, second);
            case FURTHER_FROM_ZERO -> Math.abs(second) > Math.abs(first) ? second : first;
        };
    }

    private static boolean isBreached(IncidentRule rule, double value) {
        return switch (rule.worse()) {
            case HIGHER -> value > rule.thresholdValue();
            case LOWER -> value < rule.thresholdValue();
            case FURTHER_FROM_ZERO -> Math.abs(value) > rule.thresholdValue();
        };
    }

    /**
     * Back in range only once the value is past the limit by the dead band, e.g. at or below 5.3 °C
     * for "> 5.5 °C", or within ± 0.8 °C of the setpoint for "± 1.0 °C" with a 0.2 °C dead band.
     */
    private static boolean isClear(IncidentRule rule, double value) {
        return switch (rule.worse()) {
            case HIGHER -> value <= rule.thresholdValue() - rule.deadband();
            case LOWER -> value >= rule.thresholdValue() + rule.deadband();
            case FURTHER_FROM_ZERO -> Math.abs(value) <= rule.thresholdValue() - rule.deadband();
        };
    }
}
