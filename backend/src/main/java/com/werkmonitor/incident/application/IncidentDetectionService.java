package com.werkmonitor.incident.application;

import com.werkmonitor.maintenance.MaintenanceRepository;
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
    /** Readings further apart than this are a gap: a pending alarm or clear delay starts again. */
    static final Duration DATA_GAP = Duration.ofSeconds(60);

    private final IncidentRepository incidentRepository;
    private final MaintenanceRepository maintenanceRepository;

    public IncidentDetectionService(IncidentRepository incidentRepository, MaintenanceRepository maintenanceRepository) {
        this.incidentRepository = incidentRepository;
        this.maintenanceRepository = maintenanceRepository;
    }

    public void evaluate(
            String machineId,
            Instant measuredAt,
            Map<String, MetricValue> measurements
    ) {
        boolean inMaintenance = maintenanceRepository.isRunning(machineId, Instant.now());
        for (IncidentRule rule : incidentRepository.findEnabledRulesByMachineIdForUpdate(machineId)) {
            if (rule.isNoData()) {
                // Checked on a timer by NoDataMonitor; a reading arriving means the data is back.
                resolveNoData(rule);
                continue;
            }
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

            // After a gap in the data the delay starts again: a door that read OPEN before an hour
            // without data and OPEN again now has not been open for an hour.
            boolean afterGap = rule.lastEvaluatedAt() != null
                    && Duration.between(rule.lastEvaluatedAt(), measuredAt).compareTo(DATA_GAP) > 0;

            Optional<UUID> activeIncidentId = incidentRepository.findActiveIncidentId(rule.id());
            if (activeIncidentId.isPresent()) {
                evaluateActive(rule, activeIncidentId.orElseThrow(), value, applies, afterGap, measuredAt);
            } else if (inMaintenance) {
                // Maintenance mode: no new alarm, and no alarm delay running. When it ends, the full
                // alarm delay starts again from the next reading out of range.
                incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
            } else {
                evaluateNormal(rule, value, applies, afterGap, measuredAt, stateText(rule, measurements));
            }
        }
    }

    /**
     * The value the rule checks: the metric itself, for DEVIATES_FROM the metric minus its reference
     * (e.g. air temperature minus setpoint), and for EQUALS / NOT_EQUALS 1 when the metric is in the
     * alarm state (e.g. powerSource BATTERY, deviceFault not NONE) and 0 otherwise. Null when a value is missing or of the wrong kind.
     */
    private static Double ruleValue(IncidentRule rule, Map<String, MetricValue> measurements) {
        if (rule.worse() == IncidentRule.Worse.MATCH) {
            MetricValue metric = measurements.get(rule.metricKey());
            if (metric == null || metric.value() == null) {
                return null;
            }
            return rule.isAlarmState(String.valueOf(metric.value())) ? 1.0 : 0.0;
        }
        Double value = number(measurements.get(rule.metricKey()), rule.unit());
        if (value == null || rule.referenceMetricKey() == null) {
            return value;
        }
        Double reference = number(measurements.get(rule.referenceMetricKey()), rule.unit());
        // Rounded so that 38.56 - 36.8 is stored as 1.76, not 1.7600000000000051.
        return reference == null ? null : Math.round((value - reference) * 1e6) / 1e6;
    }

    private void resolveNoData(IncidentRule rule) {
        incidentRepository.findActiveIncidentId(rule.id()).ifPresent(incidentId -> {
            Instant now = Instant.now();
            incidentRepository.resolveIncidentKeepingValue(incidentId, now);
            incidentRepository.insertEvent(incidentId, "RESOLVED", now, SYSTEM_ACTOR, null, "Readings are arriving again.");
        });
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
        if ("EQUALS".equals(rule.conditionOperator())) {
            return rule.conditionValue().equals(String.valueOf(metric.value()));
        }
        // Numeric condition, e.g. setpointTemperature below 37 / at least 37.
        if (!(metric.value() instanceof Number number)) {
            return null;
        }
        double limit = Double.parseDouble(rule.conditionValue());
        return "LESS_THAN".equals(rule.conditionOperator())
                ? number.doubleValue() < limit
                : number.doubleValue() >= limit;
    }

    /** No incident is open: start, continue or cancel the alarm delay. */
    private void evaluateNormal(
            IncidentRule rule, double value, boolean applies, boolean afterGap, Instant measuredAt, String stateText
    ) {
        if (!applies || !isBreached(rule, value)) {
            incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
            return;
        }

        boolean pending = rule.pendingBreachSince() != null && !afterGap;
        Instant breachSince = pending ? rule.pendingBreachSince() : measuredAt;
        double breachValue = pending && rule.pendingBreachValue() != null ? rule.pendingBreachValue() : value;

        if (!hasLasted(breachSince, measuredAt, rule.alarmDelaySeconds())) {
            incidentRepository.updateRuleState(rule.id(), measuredAt, breachSince, breachValue, null);
            return;
        }

        UUID incidentId = UUID.randomUUID();
        double peakValue = worst(rule, breachValue, value);
        incidentRepository.openIncident(incidentId, rule.id(), breachValue, peakValue, value, breachSince, measuredAt);
        incidentRepository.insertEvent(incidentId, "OPENED", measuredAt, SYSTEM_ACTOR, value, openedComment(rule, breachSince, measuredAt, stateText));
        incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
    }

    /** An incident is open: keep it open, or start, continue or cancel the clear delay. */
    private void evaluateActive(
            IncidentRule rule, UUID incidentId, double value, boolean applies, boolean afterGap, Instant measuredAt
    ) {
        if (applies && !isClear(rule, value)) {
            incidentRepository.updateActiveIncident(incidentId, value, measuredAt, rule.worse());
            incidentRepository.updateRuleState(rule.id(), measuredAt, null, null, null);
            return;
        }

        Instant clearSince = rule.pendingClearSince() != null && !afterGap ? rule.pendingClearSince() : measuredAt;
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

    /** For a state rule, the reported text (e.g. the fault code), so the audit trail names it. */
    private static String stateText(IncidentRule rule, Map<String, MetricValue> measurements) {
        if (rule.worse() != IncidentRule.Worse.MATCH) {
            return null;
        }
        MetricValue metric = measurements.get(rule.metricKey());
        return metric == null || metric.value() == null ? null : String.valueOf(metric.value());
    }

    private static String openedComment(IncidentRule rule, Instant breachSince, Instant openedAt, String stateText) {
        long seconds = Duration.between(breachSince, openedAt).toSeconds();
        if (rule.worse() == IncidentRule.Worse.MATCH && stateText != null) {
            return rule.metricKey() + " reported " + stateText
                    + (rule.alarmDelaySeconds() == 0 ? "." : " for " + seconds + " s (alarm delay " + rule.alarmDelaySeconds() + " s).");
        }
        if (rule.alarmDelaySeconds() == 0) {
            return null;
        }
        return "Outside the limit for " + seconds + " s (alarm delay " + rule.alarmDelaySeconds() + " s).";
    }

    private static double worst(IncidentRule rule, double first, double second) {
        return switch (rule.worse()) {
            case HIGHER, MATCH -> Math.max(first, second);
            case LOWER -> Math.min(first, second);
            case FURTHER_FROM_ZERO -> Math.abs(second) > Math.abs(first) ? second : first;
        };
    }

    private static boolean isBreached(IncidentRule rule, double value) {
        return switch (rule.worse()) {
            case HIGHER -> value > rule.thresholdValue();
            case LOWER -> value < rule.thresholdValue();
            case FURTHER_FROM_ZERO -> Math.abs(value) > rule.thresholdValue();
            case MATCH -> value >= 1.0;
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
            case MATCH -> value < 1.0;
        };
    }
}
