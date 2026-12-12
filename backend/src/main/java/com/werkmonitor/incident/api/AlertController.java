package com.werkmonitor.incident.api;

import java.security.Principal;
import com.werkmonitor.incident.application.IncidentAcknowledgementService;
import com.werkmonitor.incident.application.IncidentQueryService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/incidents")
public class AlertController {
    private static final String TOTAL_COUNT_HEADER = "X-Total-Count";


    private final IncidentQueryService incidentQueryService;
    private final IncidentAcknowledgementService acknowledgementService;

    public AlertController(
            IncidentQueryService incidentQueryService,
            IncidentAcknowledgementService acknowledgementService
    ) {
        this.incidentQueryService = incidentQueryService;
        this.acknowledgementService = acknowledgementService;
    }

    /**
     * Incidents across all machines: active first, then unacknowledged, then critical, then newest
     * first. Paged with {@code limit} and {@code offset}; the {@code X-Total-Count} header says how
     * many match in total.
     *
     * @param status {@code ACTIVE} (still outside the limit), {@code OPEN} (active or not yet
     *               acknowledged) or {@code ALL}
     */
    @GetMapping
    public ResponseEntity<List<AlertResponse>> listAlerts(
            @RequestParam(name = "status", defaultValue = "ACTIVE") String status,
            @RequestParam(name = "limit", defaultValue = "20") int limit,
            @RequestParam(name = "offset", defaultValue = "0") int offset
    ) {
        IncidentQueryService.AlertPage page = incidentQueryService.listAlerts(status, limit, offset);
        return ResponseEntity.ok()
                .header(TOTAL_COUNT_HEADER, String.valueOf(page.total()))
                .body(page.alerts());
    }

    @PostMapping("/{incidentId}/acknowledge")
    public AlertResponse acknowledge(
            @PathVariable("incidentId") UUID incidentId,
            @Valid @RequestBody AcknowledgeRequest request,
            Principal user
    ) {
        // The person comes from the login session, never from the request body.
        return acknowledgementService.acknowledge(incidentId, user.getName(), request.comment());
    }

    /** The incident's audit trail, oldest first. */
    @GetMapping("/{incidentId}/events")
    public List<IncidentEventResponse> listEvents(@PathVariable("incidentId") UUID incidentId) {
        return incidentQueryService.listEvents(incidentId);
    }
}
