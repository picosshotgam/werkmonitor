package com.werkmonitor.incident.application;

import com.werkmonitor.maintenance.MaintenanceRepository;
import com.werkmonitor.incident.persistence.IncidentRepository;
import com.werkmonitor.incident.persistence.IncidentRule;
import com.werkmonitor.measurement.application.MeasurementEventStream;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Optional;
import java.util.UUID;

/**
 * Opens a "No data received" alarm when a machine has sent nothing for longer than its NO_DATA
 * rule allows. Incoming readings cannot notice silence, so this runs on a timer; the alarm resolves
 * as soon as the next reading arrives ({@link IncidentDetectionService}).
 *
 * <p>No alarm opens while the machine is in maintenance mode. Times use the server clock ({@code received_at}), because a silent machine sends no
 * timestamps. Limits:
 * <ul>
 *   <li>After the backend starts, each machine gets one timeout window before it can alarm, so a
 *       restart does not open and notify a no-data alarm for every machine.</li>
 *   <li>A machine that has never sent a reading is not checked (not in operation yet).</li>
 *   <li>If the backend itself is down, nothing can alarm; that needs a watchdog outside the
 *       backend (see docs/machines/README.md).</li>
 * </ul>
 */
@Service
public class NoDataMonitor {

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault());

    private final IncidentRepository incidentRepository;
    private final MaintenanceRepository maintenanceRepository;
    private final MeasurementEventStream eventStream;
    private final TransactionTemplate transactionTemplate;
    private final Instant startedAt = Instant.now();

    public NoDataMonitor(
            IncidentRepository incidentRepository,
            MaintenanceRepository maintenanceRepository,
            MeasurementEventStream eventStream,
            TransactionTemplate transactionTemplate
    ) {
        this.incidentRepository = incidentRepository;
        this.maintenanceRepository = maintenanceRepository;
        this.eventStream = eventStream;
        this.transactionTemplate = transactionTemplate;
    }

    @Scheduled(fixedDelayString = "${werkmonitor.no-data.check-interval:PT5S}")
    public void check() {
        Instant now = Instant.now();
        for (IncidentRule rule : incidentRepository.findEnabledNoDataRules()) {
            Boolean changed = transactionTemplate.execute(status -> checkRule(rule.id(), now));
            if (Boolean.TRUE.equals(changed)) {
                eventStream.publishAlertsChanged(rule.machineId());
            }
        }
    }

    private static Instant latest(Instant first, Instant second) {
        return first.isAfter(second) ? first : second;
    }

    /** Returns true when an alarm was opened, so dashboards reload their alerts. */
    private boolean checkRule(UUID ruleId, Instant now) {
        Optional<IncidentRule> locked = incidentRepository.lockEnabledRule(ruleId);
        if (locked.isEmpty()) {
            return false;
        }
        IncidentRule rule = locked.get();
        Duration timeout = Duration.ofMillis(Math.round(rule.thresholdValue() * 1000));
        Optional<Instant> lastReceived = incidentRepository.findLastReceivedAt(rule.machineId());
        if (lastReceived.isEmpty()) {
            return false;
        }

        // Silence is counted from the last reading, but never from before the backend started or
        // before the last maintenance ended (staff may unplug a machine during maintenance).
        Instant silentSince = latest(lastReceived.get(), startedAt);
        silentSince = latest(silentSince, maintenanceRepository.findLastEnd(rule.machineId()).orElse(silentSince));
        double silentSeconds = Duration.between(lastReceived.get(), now).toMillis() / 1000.0;
        Optional<UUID> activeIncidentId = incidentRepository.findActiveIncidentId(rule.id());

        if (activeIncidentId.isPresent()) {
            incidentRepository.updateActiveIncident(activeIncidentId.get(), silentSeconds, now, rule.worse());
            return false;
        }
        if (Duration.between(silentSince, now).compareTo(timeout) <= 0
                || maintenanceRepository.isRunning(rule.machineId(), now)) {
            return false;
        }

        UUID incidentId = UUID.randomUUID();
        incidentRepository.openIncident(incidentId, rule.id(), silentSeconds, silentSeconds, silentSeconds, lastReceived.get(), now);
        incidentRepository.insertEvent(incidentId, "OPENED", now, IncidentDetectionService.SYSTEM_ACTOR, silentSeconds,
                "No reading for " + Math.round(silentSeconds) + " s (limit " + Math.round(rule.thresholdValue())
                        + " s); last reading received at " + TIME.format(lastReceived.get()) + ".");
        return true;
    }
}
