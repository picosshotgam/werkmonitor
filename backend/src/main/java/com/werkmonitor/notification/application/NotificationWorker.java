package com.werkmonitor.notification.application;

import com.werkmonitor.incident.persistence.AlertRecord;
import com.werkmonitor.incident.persistence.IncidentRepository;
import com.werkmonitor.notification.persistence.NotificationContact;
import com.werkmonitor.notification.persistence.NotificationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Tells people about alarms, outside the request that stored the reading (an outbox): a slow or
 * failing webhook never delays or rolls back incoming measurements.
 *
 * <ol>
 *   <li>A new incident is notified to the level 1 contacts.</li>
 *   <li>An incident still active and not acknowledged after the escalation delay is escalated:
 *       an ESCALATED entry is written and the level 2 contacts are notified.</li>
 * </ol>
 * Every delivery, and every failed delivery, is a NOTIFIED entry in the incident's audit trail.
 * A failed delivery is not retried.
 */
@Service
public class NotificationWorker {

    static final String SYSTEM_ACTOR = "system";
    private static final Logger log = LoggerFactory.getLogger(NotificationWorker.class);

    private final NotificationRepository notificationRepository;
    private final IncidentRepository incidentRepository;
    private final NotificationSender sender;
    private final TransactionTemplate transactionTemplate;
    private final Duration escalationDelay;

    public NotificationWorker(
            NotificationRepository notificationRepository,
            IncidentRepository incidentRepository,
            NotificationSender sender,
            TransactionTemplate transactionTemplate,
            @Value("${werkmonitor.notifications.escalation-delay:PT10M}") Duration escalationDelay
    ) {
        this.notificationRepository = notificationRepository;
        this.incidentRepository = incidentRepository;
        this.sender = sender;
        this.transactionTemplate = transactionTemplate;
        this.escalationDelay = escalationDelay;
    }

    @Scheduled(fixedDelayString = "${werkmonitor.notifications.poll-interval:PT2S}")
    public void run() {
        try {
            List<UUID> opened = transactionTemplate.execute(status -> notificationRepository.claimNewIncidents());
            for (UUID incidentId : opened) {
                notify(incidentId, 1, "OPENED");
            }

            Instant openedBefore = Instant.now().minus(escalationDelay);
            List<UUID> escalated = transactionTemplate.execute(
                    status -> notificationRepository.claimIncidentsToEscalate(openedBefore));
            for (UUID incidentId : escalated) {
                incidentRepository.insertEvent(incidentId, "ESCALATED", Instant.now(), SYSTEM_ACTOR, null,
                        "Not acknowledged within " + escalationDelay.toSeconds() + " s; escalated to level 2.");
                notify(incidentId, 2, "ESCALATED");
            }
        } catch (RuntimeException exception) {
            log.error("Notification run failed", exception);
        }
    }

    private void notify(UUID incidentId, int level, String reason) {
        AlertRecord alert = incidentRepository.findAlert(incidentId).orElse(null);
        if (alert == null) {
            return;
        }
        List<NotificationContact> contacts = notificationRepository.findEnabledContacts(level);
        if (contacts.isEmpty()) {
            log.warn("No enabled level {} notification contacts; incident {} was not notified.", level, incidentId);
        }
        for (NotificationContact contact : contacts) {
            String comment;
            try {
                comment = "Level " + level + " " + sender.send(contact, alert, reason);
            } catch (Exception exception) {
                if (exception instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                comment = "FAILED level " + level + " via " + contact.channel() + ": " + describe(exception);
                log.warn("Notification to {} failed for incident {}: {}", contact.name(), incidentId, describe(exception));
            }
            incidentRepository.insertEvent(incidentId, "NOTIFIED", Instant.now(), contact.name(), null, truncate(comment));
        }
    }

    private static String describe(Exception exception) {
        String message = exception.getMessage();
        return exception.getClass().getSimpleName() + (message == null ? "" : " " + message);
    }

    private static String truncate(String text) {
        return text.length() <= 500 ? text : text.substring(0, 497) + "...";
    }
}
