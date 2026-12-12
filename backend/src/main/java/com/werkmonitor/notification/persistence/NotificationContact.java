package com.werkmonitor.notification.persistence;

import java.util.UUID;

/**
 * Someone (or a system) told about alarms at one escalation level.
 *
 * @param channel LOG (backend log) or WEBHOOK (JSON POST to {@code address})
 */
public record NotificationContact(UUID id, String name, int escalationLevel, String channel, String address) {
}
