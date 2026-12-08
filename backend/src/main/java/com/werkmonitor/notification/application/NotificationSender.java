package com.werkmonitor.notification.application;

import com.werkmonitor.incident.persistence.AlertRecord;
import com.werkmonitor.incident.persistence.IncidentRecord;
import com.werkmonitor.notification.persistence.NotificationContact;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Delivers one notification over a contact's channel. Only equipment data is sent: machine,
 * rule, value and times, never patient data.
 */
@Component
public class NotificationSender {

    private static final Logger log = LoggerFactory.getLogger(NotificationSender.class);

    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;
    private final Duration timeout;

    public NotificationSender(
            ObjectMapper objectMapper,
            @Value("${werkmonitor.notifications.webhook-timeout:PT3S}") Duration timeout
    ) {
        this.objectMapper = objectMapper;
        this.timeout = timeout;
        this.httpClient = HttpClient.newBuilder().connectTimeout(timeout).build();
    }

    /**
     * @param reason OPENED or ESCALATED
     * @return a short delivery note for the audit trail, e.g. "via WEBHOOK, HTTP 200"
     * @throws Exception when the notification could not be delivered
     */
    public String send(NotificationContact contact, AlertRecord alert, String reason) throws Exception {
        String message = message(alert, reason);
        return switch (contact.channel()) {
            case "LOG" -> {
                log.warn("[NOTIFY level {} -> {}] {}", contact.escalationLevel(), contact.name(), message);
                yield "via LOG";
            }
            case "WEBHOOK" -> "via WEBHOOK, HTTP " + postWebhook(contact, alert, reason, message);
            default -> throw new IllegalStateException("Unknown channel " + contact.channel());
        };
    }

    private int postWebhook(NotificationContact contact, AlertRecord alert, String reason, String message)
            throws Exception {
        IncidentRecord incident = alert.incident();
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("reason", reason);
        payload.put("escalationLevel", contact.escalationLevel());
        payload.put("message", message);
        payload.put("incidentId", incident.id().toString());
        payload.put("machineId", alert.machineId());
        payload.put("machineName", alert.machineDisplayName());
        payload.put("rule", incident.ruleName());
        payload.put("severity", incident.severity());
        payload.put("status", incident.status());
        payload.put("latestValue", incident.latestValue());
        payload.put("unit", incident.unit());
        payload.put("conditionStartedAt", incident.conditionStartedAt().toString());
        payload.put("openedAt", incident.openedAt().toString());

        HttpRequest request = HttpRequest.newBuilder(URI.create(contact.address()))
                .timeout(timeout)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)))
                .build();
        HttpResponse<Void> response = httpClient.send(request, HttpResponse.BodyHandlers.discarding());
        if (response.statusCode() / 100 != 2) {
            throw new IllegalStateException("HTTP " + response.statusCode());
        }
        return response.statusCode();
    }

    /** "ESCALATED: CRITICAL Mains power lost on Blood refrigerator (BBR-001), status ACTIVE". */
    static String message(AlertRecord alert, String reason) {
        IncidentRecord incident = alert.incident();
        return reason + ": " + incident.severity() + " " + incident.ruleName() + " on "
                + alert.machineDisplayName() + " (" + alert.machineId() + "), status " + incident.status();
    }
}
