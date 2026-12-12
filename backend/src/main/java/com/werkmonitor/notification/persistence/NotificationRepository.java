package com.werkmonitor.notification.persistence;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

@Repository
public class NotificationRepository {

    private static final int BATCH_SIZE = 20;

    private final JdbcTemplate jdbcTemplate;

    public NotificationRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * Marks newly opened incidents as notified at level 1 and returns them. The conditional update
     * claims each incident once, so it is never notified twice, even with several workers.
     */
    public List<UUID> claimNewIncidents() {
        return jdbcTemplate.query("""
                        UPDATE incidents SET notification_level = 1
                        WHERE id IN (
                            SELECT id FROM incidents
                            WHERE notification_level = 0
                            ORDER BY opened_at
                            LIMIT ?
                            FOR UPDATE SKIP LOCKED
                        )
                        RETURNING id
                        """,
                (resultSet, rowNumber) -> resultSet.getObject("id", UUID.class),
                BATCH_SIZE
        );
    }

    /** Marks active, unacknowledged incidents opened before {@code openedBefore} as escalated. */
    public List<UUID> claimIncidentsToEscalate(Instant openedBefore) {
        return jdbcTemplate.query("""
                        UPDATE incidents SET notification_level = 2
                        WHERE id IN (
                            SELECT id FROM incidents
                            WHERE notification_level = 1
                              AND status = 'ACTIVE'
                              AND acknowledged_at IS NULL
                              AND opened_at <= ?
                            ORDER BY opened_at
                            LIMIT ?
                            FOR UPDATE SKIP LOCKED
                        )
                        RETURNING id
                        """,
                (resultSet, rowNumber) -> resultSet.getObject("id", UUID.class),
                OffsetDateTime.ofInstant(openedBefore, ZoneOffset.UTC),
                BATCH_SIZE
        );
    }

    public List<NotificationContact> findEnabledContacts(int escalationLevel) {
        return jdbcTemplate.query("""
                        SELECT id, name, escalation_level, channel, address
                        FROM notification_contacts
                        WHERE enabled = TRUE AND escalation_level = ?
                        ORDER BY name
                        """,
                (resultSet, rowNumber) -> new NotificationContact(
                        resultSet.getObject("id", UUID.class),
                        resultSet.getString("name"),
                        resultSet.getInt("escalation_level"),
                        resultSet.getString("channel"),
                        resultSet.getString("address")
                ),
                escalationLevel
        );
    }
}
