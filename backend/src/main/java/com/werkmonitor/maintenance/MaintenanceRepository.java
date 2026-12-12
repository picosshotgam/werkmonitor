package com.werkmonitor.maintenance;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public class MaintenanceRepository {

    public record MaintenanceWindow(
            UUID id,
            String machineId,
            String reason,
            String startedBy,
            Instant startedAt,
            Instant endsAt
    ) {
    }

    private static final String COLUMNS = "id, machine_id, reason, started_by, started_at, ends_at";
    private static final RowMapper<MaintenanceWindow> MAPPER = (resultSet, rowNumber) -> new MaintenanceWindow(
            resultSet.getObject("id", UUID.class),
            resultSet.getString("machine_id"),
            resultSet.getString("reason"),
            resultSet.getString("started_by"),
            resultSet.getTimestamp("started_at").toInstant(),
            resultSet.getTimestamp("ends_at").toInstant()
    );

    private final JdbcTemplate jdbcTemplate;

    public MaintenanceRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /** Running windows of all machines (not ended, planned end not yet reached). */
    public List<MaintenanceWindow> findRunning(Instant now) {
        return jdbcTemplate.query(
                "SELECT " + COLUMNS + " FROM maintenance_windows WHERE ended_at IS NULL AND ends_at > ? ORDER BY machine_id",
                MAPPER, Timestamp.from(now));
    }

    public Optional<MaintenanceWindow> findRunning(String machineId, Instant now) {
        return jdbcTemplate.query(
                "SELECT " + COLUMNS + " FROM maintenance_windows WHERE machine_id = ? AND ended_at IS NULL AND ends_at > ?",
                MAPPER, machineId, Timestamp.from(now)).stream().findFirst();
    }

    public boolean isRunning(String machineId, Instant now) {
        return findRunning(machineId, now).isPresent();
    }

    /** Windows whose planned end has passed but that were not ended yet. */
    public List<MaintenanceWindow> findExpired(Instant now) {
        return jdbcTemplate.query(
                "SELECT " + COLUMNS + " FROM maintenance_windows WHERE ended_at IS NULL AND ends_at <= ? FOR UPDATE SKIP LOCKED",
                MAPPER, Timestamp.from(now));
    }

    /** When the machine's last maintenance ended, if ever. */
    public Optional<Instant> findLastEnd(String machineId) {
        return jdbcTemplate.query(
                "SELECT MAX(ended_at) AS last_end FROM maintenance_windows WHERE machine_id = ?",
                (resultSet, rowNumber) -> {
                    Timestamp lastEnd = resultSet.getTimestamp("last_end");
                    return lastEnd == null ? null : lastEnd.toInstant();
                },
                machineId
        ).stream().filter(java.util.Objects::nonNull).findFirst();
    }

    public void insert(MaintenanceWindow window) {
        jdbcTemplate.update("""
                        INSERT INTO maintenance_windows (id, machine_id, reason, started_by, started_at, ends_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                window.id(), window.machineId(), window.reason(), window.startedBy(),
                Timestamp.from(window.startedAt()), Timestamp.from(window.endsAt()));
    }

    public void end(UUID id, Instant endedAt, String endedBy) {
        jdbcTemplate.update(
                "UPDATE maintenance_windows SET ended_at = ?, ended_by = ? WHERE id = ? AND ended_at IS NULL",
                Timestamp.from(endedAt), endedBy, id);
    }
}
