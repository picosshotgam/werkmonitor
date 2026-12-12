package com.werkmonitor.incident.application;

import com.werkmonitor.incident.api.AlertResponse;
import com.werkmonitor.incident.persistence.IncidentRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.UUID;

/**
 * Records that a person has seen an incident and what they checked or did.
 *
 * <p>An incident can be acknowledged while it is still active or after it is back to normal. It only
 * leaves the open alert list once it is both resolved and acknowledged, so an excursion that recovered
 * on its own (for example, blood that was warm for 20 minutes) is still reviewed by someone.
 */
@Service
public class IncidentAcknowledgementService {

    private final IncidentRepository incidentRepository;

    public IncidentAcknowledgementService(IncidentRepository incidentRepository) {
        this.incidentRepository = incidentRepository;
    }

    @Transactional
    public AlertResponse acknowledge(UUID incidentId, String acknowledgedBy, String comment) {
        if (!incidentRepository.incidentExists(incidentId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Incident not found.");
        }

        String actor = acknowledgedBy.strip();
        String note = comment.strip();
        Instant now = Instant.now();
        if (!incidentRepository.acknowledgeIncident(incidentId, now, actor, note)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Incident is already acknowledged.");
        }
        incidentRepository.insertEvent(incidentId, "ACKNOWLEDGED", now, actor, null, note);

        return incidentRepository.findAlert(incidentId)
                .map(IncidentQueryService::toAlertResponse)
                .orElseThrow();
    }
}
