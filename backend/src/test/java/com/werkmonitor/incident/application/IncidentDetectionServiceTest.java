package com.werkmonitor.incident.application;

import com.werkmonitor.incident.persistence.IncidentRepository;
import com.werkmonitor.incident.persistence.IncidentRule;
import com.werkmonitor.maintenance.MaintenanceRepository;
import com.werkmonitor.measurement.api.MeasurementRequest.MetricValue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The alarm engine: when an incident opens and when it resolves. The limits used here are the real
 * ones from the manuals (docs/sources.md), e.g. the blood fridge warm alarm at 5.5 °C.
 */
class IncidentDetectionServiceTest {

    private static final String FRIDGE = "BBR-001";
    private static final String INCUBATOR = "NICU-001";
    private static final Instant T0 = Instant.parse("2026-12-14T10:00:00Z");

    private IncidentRepository incidents;
    private MaintenanceRepository maintenance;
    private IncidentDetectionService service;

    @BeforeEach
    void setUp() {
        incidents = mock(IncidentRepository.class);
        maintenance = mock(MaintenanceRepository.class);
        service = new IncidentDetectionService(incidents, maintenance);
        when(incidents.findActiveIncidentId(any())).thenReturn(Optional.empty());
    }

    // ---------- Opening ----------

    @Test
    void opensAtOnceAboveTheLimitWhenThereIsNoAlarmDelay() {
        IncidentRule rule = fridgeHigh(0, null);
        rules(FRIDGE, rule);

        service.evaluate(FRIDGE, T0, Map.of("internalTemperature", celsius(5.6)));

        verify(incidents).openIncident(any(), eq(rule.id()), eq(5.6), eq(5.6), eq(5.6), eq(T0), eq(T0));
    }

    @Test
    void staysQuietInsideTheLimit() {
        IncidentRule rule = fridgeHigh(0, null);
        rules(FRIDGE, rule);

        service.evaluate(FRIDGE, T0, Map.of("internalTemperature", celsius(5.5)));

        verifyNothingOpened();
        verify(incidents).updateRuleState(rule.id(), T0, null, null, null);
    }

    @Test
    void alarmDelayWaitsBeforeOpening() {
        IncidentRule first = fridgeHigh(10, null);
        rules(FRIDGE, first);

        service.evaluate(FRIDGE, T0, Map.of("internalTemperature", celsius(5.8)));

        verifyNothingOpened();
        // The breach is remembered, so the next reading can continue the delay.
        verify(incidents).updateRuleState(first.id(), T0, T0, 5.8, null);
    }

    @Test
    void opensOnceTheAlarmDelayHasPassed() {
        IncidentRule pending = fridgeHigh(10, T0);
        rules(FRIDGE, pending);
        Instant later = T0.plusSeconds(10);

        service.evaluate(FRIDGE, later, Map.of("internalTemperature", celsius(6.1)));

        // Trigger value from the first reading, peak is the worse of both, opened after 10 s.
        verify(incidents).openIncident(any(), eq(pending.id()), eq(5.8), eq(6.1), eq(6.1), eq(T0), eq(later));
    }

    @Test
    void lowLimitOpensBelowTwoDegrees() {
        IncidentRule rule = rule(FRIDGE, "internalTemperature", "LESS_THAN", null, null, 2.0, "°C", 0, 10, 0.2,
                null, null, null);
        rules(FRIDGE, rule);

        service.evaluate(FRIDGE, T0, Map.of("internalTemperature", celsius(1.9)));

        verify(incidents).openIncident(any(), eq(rule.id()), eq(1.9), eq(1.9), eq(1.9), eq(T0), eq(T0));
    }

    @Test
    void ignoresAReadingWithTheWrongUnit() {
        rules(FRIDGE, fridgeHigh(0, null));

        service.evaluate(FRIDGE, T0, Map.of("internalTemperature", new MetricValue(42.0, "°F")));

        verifyNothingOpened();
    }

    @Test
    void maintenanceModeOpensNoNewAlarm() {
        IncidentRule rule = fridgeHigh(0, null);
        rules(FRIDGE, rule);
        when(maintenance.isRunning(eq(FRIDGE), any())).thenReturn(true);

        service.evaluate(FRIDGE, T0, Map.of("internalTemperature", celsius(9.0)));

        verifyNothingOpened();
        verify(incidents).updateRuleState(rule.id(), T0, null, null, null);
    }

    // ---------- Resolving ----------

    @Test
    void staysOpenInsideTheDeadBand() {
        IncidentRule rule = fridgeHigh(0, null);
        UUID incident = activeIncident(rule);

        // Limit 5.5 °C, dead band 0.2 °C: 5.4 °C is not yet back in range.
        service.evaluate(FRIDGE, T0, Map.of("internalTemperature", celsius(5.4)));

        verify(incidents, never()).resolveIncident(any(), anyDouble(), any());
        verify(incidents).updateActiveIncident(incident, 5.4, T0, IncidentRule.Worse.HIGHER);
    }

    @Test
    void waitsForTheClearDelayBeforeResolving() {
        IncidentRule rule = fridgeHigh(0, null);
        activeIncident(rule);

        service.evaluate(FRIDGE, T0, Map.of("internalTemperature", celsius(5.2)));

        verify(incidents, never()).resolveIncident(any(), anyDouble(), any());
        verify(incidents).updateRuleState(rule.id(), T0, null, null, T0);
    }

    @Test
    void resolvesAfterTheClearDelay() {
        IncidentRule clearing = rule(FRIDGE, "internalTemperature", "GREATER_THAN", null, null, 5.5, "°C", 0, 10, 0.2,
                null, T0, null);
        UUID incident = activeIncident(clearing);
        Instant later = T0.plusSeconds(10);

        service.evaluate(FRIDGE, later, Map.of("internalTemperature", celsius(4.1)));

        verify(incidents).resolveIncident(incident, 4.1, later);
        verify(incidents).insertEvent(eq(incident), eq("RESOLVED"), eq(later), anyString(), eq(4.1), isNull());
    }

    // ---------- State alarms ----------

    @Test
    void powerOnBatteryOpensAStateAlarm() {
        IncidentRule rule = rule(FRIDGE, "powerSource", "EQUALS", null, "BATTERY", 1, null, 0, 10, 0,
                null, null, null);
        rules(FRIDGE, rule);

        service.evaluate(FRIDGE, T0, Map.of("powerSource", new MetricValue("BATTERY", null)));

        verify(incidents).openIncident(any(), eq(rule.id()), eq(1.0), eq(1.0), eq(1.0), eq(T0), eq(T0));
    }

    @Test
    void deviceFaultOpensForAnyCodeButNone() {
        IncidentRule rule = rule(INCUBATOR, "deviceFault", "NOT_EQUALS", null, "NONE", 1, null, 0, 10, 0,
                null, null, null);
        rules(INCUBATOR, rule);

        service.evaluate(INCUBATOR, T0, Map.of("deviceFault", new MetricValue("NONE", null)));
        verifyNothingOpened();

        service.evaluate(INCUBATOR, T0.plusSeconds(2), Map.of("deviceFault", new MetricValue("AIR_PROBE_DISCONNECTED", null)));
        verify(incidents).openIncident(any(), eq(rule.id()), eq(1.0), eq(1.0), eq(1.0), any(), any());
    }

    // ---------- Limits relative to the setpoint, and conditions ----------

    @Test
    void highAirTemperatureComparesWithTheSetpointInAirMode() {
        // GE Giraffe: High Air Temp more than 1.5 °C over the air set temperature, air mode only.
        IncidentRule rule = airHigh();
        rules(INCUBATOR, rule);

        service.evaluate(INCUBATOR, T0, incubator("AIR", 38.4, 36.8));

        verify(incidents).openIncident(any(), eq(rule.id()), eq(1.6), eq(1.6), eq(1.6), eq(T0), eq(T0));
    }

    @Test
    void highAirTemperatureStaysQuietAtExactlyPlusOnePointFive() {
        rules(INCUBATOR, airHigh());

        service.evaluate(INCUBATOR, T0, incubator("AIR", 38.3, 36.8));

        verifyNothingOpened();
    }

    @Test
    void airRuleDoesNotApplyInSkinMode() {
        rules(INCUBATOR, airHigh());

        service.evaluate(INCUBATOR, T0, incubator("SKIN", 38.4, 36.8));

        verifyNothingOpened();
    }

    @Test
    void over38AppliesOnlyWhenTheSetpointIsBelow37() {
        // GE Giraffe: Air Temp > 38 °C for an air set temperature below 37 °C.
        IncidentRule rule = rule(INCUBATOR, "airTemperature", "GREATER_THAN", null, null, 38.0, "°C", 0, 10, 0.2,
                null, null, null, "setpointTemperature", "LESS_THAN", "37");
        rules(INCUBATOR, rule);

        service.evaluate(INCUBATOR, T0, incubator("AIR", 38.5, 37.5));
        verifyNothingOpened();

        service.evaluate(INCUBATOR, T0.plusSeconds(2), incubator("AIR", 38.5, 36.8));
        verify(incidents).openIncident(any(), eq(rule.id()), eq(38.5), eq(38.5), eq(38.5), any(), any());
    }

    // ---------- Helpers ----------

    private void rules(String machine, IncidentRule... rules) {
        when(incidents.findEnabledRulesByMachineIdForUpdate(machine)).thenReturn(List.of(rules));
    }

    private UUID activeIncident(IncidentRule rule) {
        UUID incident = UUID.randomUUID();
        rules(rule.machineId(), rule);
        when(incidents.findActiveIncidentId(rule.id())).thenReturn(Optional.of(incident));
        return incident;
    }

    private void verifyNothingOpened() {
        verify(incidents, never()).openIncident(any(), any(), anyDouble(), anyDouble(), anyDouble(), any(), any());
    }

    private static MetricValue celsius(double value) {
        return new MetricValue(value, "°C");
    }

    private static Map<String, MetricValue> incubator(String mode, double air, double setpoint) {
        return Map.of(
                "controlMode", new MetricValue(mode, null),
                "airTemperature", celsius(air),
                "setpointTemperature", celsius(setpoint));
    }

    /** Blood fridge warm alarm, TSX blood bank manual: above 5.5 °C, dead band 0.2 °C, clear delay 10 s. */
    private static IncidentRule fridgeHigh(int alarmDelay, Instant pendingSince) {
        return rule(FRIDGE, "internalTemperature", "GREATER_THAN", null, null, 5.5, "°C", alarmDelay, 10, 0.2,
                pendingSince, null, null);
    }

    private static IncidentRule airHigh() {
        return rule(INCUBATOR, "airTemperature", "GREATER_THAN", "setpointTemperature", null, 1.5, "°C", 0, 10, 0.2,
                null, null, null, "controlMode", "EQUALS", "AIR");
    }

    private static IncidentRule rule(
            String machine, String metric, String operator, String reference, String match, double threshold,
            String unit, int alarmDelay, int clearDelay, double deadband,
            Instant pendingBreachSince, Instant pendingClearSince, Instant lastEvaluatedAt
    ) {
        return rule(machine, metric, operator, reference, match, threshold, unit, alarmDelay, clearDelay, deadband,
                pendingBreachSince, pendingClearSince, lastEvaluatedAt, null, "EQUALS", null);
    }

    private static IncidentRule rule(
            String machine, String metric, String operator, String reference, String match, double threshold,
            String unit, int alarmDelay, int clearDelay, double deadband,
            Instant pendingBreachSince, Instant pendingClearSince, Instant lastEvaluatedAt,
            String conditionMetric, String conditionOperator, String conditionValue
    ) {
        Double pendingValue = pendingBreachSince == null ? null : 5.8;
        return new IncidentRule(UUID.randomUUID(), machine, "test rule", metric, operator, reference, match,
                threshold, unit, "WARNING", lastEvaluatedAt, alarmDelay, clearDelay, deadband,
                pendingBreachSince, pendingValue, pendingClearSince, conditionMetric, conditionOperator, conditionValue);
    }
}
