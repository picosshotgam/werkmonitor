package com.werkmonitor.audit;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Append-only trail of logins, lockouts, logouts and maintenance mode (table audit_log). */
@Repository
public class AuditLogRepository {

    public record AuditEntry(Instant occurredAt, String actor, String action, String machineId, String details) {
    }

    private final JdbcTemplate jdbcTemplate;

    public AuditLogRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public void record(String actor, String action, String machineId, String details) {
        jdbcTemplate.update(
                "INSERT INTO audit_log (id, occurred_at, actor, action, machine_id, details) VALUES (?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(),
                Timestamp.from(Instant.now()),
                truncate(actor, 100),
                action,
                machineId,
                truncate(details, 500)
        );
    }

    public List<AuditEntry> findByMachine(String machineId, int limit) {
        return jdbcTemplate.query("""
                        SELECT occurred_at, actor, action, machine_id, details
                        FROM audit_log WHERE machine_id = ? ORDER BY occurred_at DESC LIMIT ?
                        """,
                (resultSet, rowNumber) -> new AuditEntry(
                        resultSet.getTimestamp("occurred_at").toInstant(),
                        resultSet.getString("actor"),
                        resultSet.getString("action"),
                        resultSet.getString("machine_id"),
                        resultSet.getString("details")
                ),
                machineId,
                limit
        );
    }

    private static String truncate(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() <= max ? value : value.substring(0, max);
    }
}
