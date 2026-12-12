package com.werkmonitor.maintenance;

import com.werkmonitor.audit.AuditLogRepository;
import com.werkmonitor.maintenance.MaintenanceRepository.MaintenanceWindow;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.List;

@RestController
public class MaintenanceController {

    /** How long, and why. Who starts it is taken from the login session. */
    public record StartRequest(@Min(1) int minutes, @NotBlank @Size(max = 300) String reason) {
    }

    public record MaintenanceStatus(List<MaintenanceWindow> running, long maxMinutes) {
    }

    private final MaintenanceService service;
    private final AuditLogRepository auditLog;

    public MaintenanceController(MaintenanceService service, AuditLogRepository auditLog) {
        this.service = service;
        this.auditLog = auditLog;
    }

    @GetMapping("/api/v1/maintenance")
    public MaintenanceStatus running() {
        return new MaintenanceStatus(service.running(), service.maxDuration().toMinutes());
    }

    @PostMapping("/api/v1/equipment/{machineId}/maintenance")
    @ResponseStatus(HttpStatus.CREATED)
    public MaintenanceWindow start(
            @PathVariable("machineId") String machineId,
            @Valid @RequestBody StartRequest request,
            Principal user
    ) {
        return service.start(machineId, request.minutes(), request.reason(), user.getName());
    }

    @PostMapping("/api/v1/equipment/{machineId}/maintenance/end")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void end(@PathVariable("machineId") String machineId, Principal user) {
        service.end(machineId, user.getName());
    }

    /** The machine's maintenance and audit entries, newest first. */
    @GetMapping("/api/v1/equipment/{machineId}/audit-log")
    public List<AuditLogRepository.AuditEntry> auditLog(@PathVariable("machineId") String machineId) {
        return auditLog.findByMachine(machineId, 50);
    }
}
