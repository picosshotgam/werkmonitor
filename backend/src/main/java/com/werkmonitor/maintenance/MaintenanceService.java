package com.werkmonitor.maintenance;

import com.werkmonitor.audit.AuditLogRepository;
import com.werkmonitor.incident.persistence.IncidentRepository;
import com.werkmonitor.maintenance.MaintenanceRepository.MaintenanceWindow;
import com.werkmonitor.measurement.application.MeasurementEventStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Starts, ends and expires maintenance windows, and writes each step to the audit log.
 * While a window runs, {@code IncidentDetectionService} and {@code NoDataMonitor} open no new
 * alarms for the machine.
 */
@Service
public class MaintenanceService {

    static final String SYSTEM_ACTOR = "system";

    private final MaintenanceRepository repository;
    private final IncidentRepository incidentRepository;
    private final AuditLogRepository auditLog;
    private final MeasurementEventStream eventStream;
    private final TransactionTemplate transactionTemplate;
    private final Duration maxDuration;

    public MaintenanceService(
            MaintenanceRepository repository,
            IncidentRepository incidentRepository,
            AuditLogRepository auditLog,
            MeasurementEventStream eventStream,
            TransactionTemplate transactionTemplate,
            @Value("${werkmonitor.maintenance.max-duration:PT8H}") Duration maxDuration
    ) {
        this.repository = repository;
        this.incidentRepository = incidentRepository;
        this.auditLog = auditLog;
        this.eventStream = eventStream;
        this.transactionTemplate = transactionTemplate;
        this.maxDuration = maxDuration;
    }

    public List<MaintenanceWindow> running() {
        return repository.findRunning(Instant.now());
    }

    public Duration maxDuration() {
        return maxDuration;
    }

    @Transactional
    public MaintenanceWindow start(String machineId, int minutes, String reason, String user) {
        if (!incidentRepository.machineExists(machineId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Machine not found.");
        }
        Duration duration = Duration.ofMinutes(minutes);
        if (minutes <= 0 || duration.compareTo(maxDuration) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Duration must be between 1 and " + maxDuration.toMinutes() + " minutes.");
        }
        Instant now = Instant.now();
        endExpired(now);
        MaintenanceWindow window = new MaintenanceWindow(UUID.randomUUID(), machineId, reason.strip(), user, now, now.plus(duration));
        try {
            repository.insert(window);
        } catch (DuplicateKeyException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Maintenance mode is already on for this machine.");
        }
        auditLog.record(user, "MAINTENANCE_STARTED", machineId,
                "For " + minutes + " min: " + window.reason());
        eventStream.publishAlertsChanged(machineId);
        return window;
    }

    @Transactional
    public void end(String machineId, String user) {
        Instant now = Instant.now();
        MaintenanceWindow window = repository.findRunning(machineId, now)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Maintenance mode is not on for this machine."));
        repository.end(window.id(), now, user);
        auditLog.record(user, "MAINTENANCE_ENDED", machineId,
                "Ended early after " + Duration.between(window.startedAt(), now).toMinutes() + " min.");
        eventStream.publishAlertsChanged(machineId);
    }

    /** Ends windows whose time is up. Alarms are armed again from the next reading. */
    @Scheduled(fixedDelayString = "${werkmonitor.no-data.check-interval:PT5S}")
    public void expire() {
        List<MaintenanceWindow> expired = transactionTemplate.execute(status -> endExpired(Instant.now()));
        if (expired != null) {
            expired.forEach(window -> eventStream.publishAlertsChanged(window.machineId()));
        }
    }

    private List<MaintenanceWindow> endExpired(Instant now) {
        List<MaintenanceWindow> expired = repository.findExpired(now);
        for (MaintenanceWindow window : expired) {
            repository.end(window.id(), window.endsAt(), SYSTEM_ACTOR);
            auditLog.record(SYSTEM_ACTOR, "MAINTENANCE_EXPIRED", window.machineId(),
                    "Planned end reached; alarms active again (started by " + window.startedBy() + ").");
        }
        return expired;
    }
}
