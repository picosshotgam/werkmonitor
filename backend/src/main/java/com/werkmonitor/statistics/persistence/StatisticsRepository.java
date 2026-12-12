package com.werkmonitor.statistics.persistence;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public class StatisticsRepository {

    /** Door metrics the simulators and gateway report, in order of preference. */
    public static final List<String> DOOR_KEYS = List.of("doorOpen", "doorStatus", "accessDoorOpen");

    /** Readings further apart than this are a gap in the data, not one continuous door state. */
    private static final String DATA_GAP = "60 seconds";

    private final JdbcTemplate jdbcTemplate;

    public StatisticsRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public record ResetRecord(Instant resetAt, String resetBy, String comment) {
    }

    public record MinMax(Double min, Double max, String unit) {
    }

    /** One door opening: when it started, and when it ended (null while still open). */
    public record DoorOpening(Instant openedAt, Instant closedAt) {
    }

    public boolean machineExists(String machineId) {
        Boolean exists = jdbcTemplate.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM equipment WHERE machine_id = ?)",
                Boolean.class,
                machineId
        );
        return Boolean.TRUE.equals(exists);
    }

    public Optional<ResetRecord> findLatestReset(String machineId) {
        return jdbcTemplate.query("""
                        SELECT reset_at, reset_by, comment
                        FROM statistics_resets
                        WHERE machine_id = ?
                        ORDER BY reset_at DESC
                        LIMIT 1
                        """,
                (resultSet, rowNumber) -> new ResetRecord(
                        resultSet.getTimestamp("reset_at").toInstant(),
                        resultSet.getString("reset_by"),
                        resultSet.getString("comment")
                ),
                machineId
        ).stream().findFirst();
    }

    public void insertReset(String machineId, Instant resetAt, String resetBy, String comment) {
        jdbcTemplate.update("""
                        INSERT INTO statistics_resets (id, machine_id, reset_at, reset_by, comment)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                UUID.randomUUID(),
                machineId,
                toUtc(resetAt),
                resetBy,
                comment
        );
    }

    /** Lowest and highest numeric value of one metric measured at or after {@code since}. */
    public MinMax findMinMax(String machineId, String metricKey, Instant since) {
        return jdbcTemplate.queryForObject("""
                        SELECT MIN((measurements -> ? ->> 'value')::double precision) AS min_value,
                               MAX((measurements -> ? ->> 'value')::double precision) AS max_value,
                               MAX(measurements -> ? ->> 'unit') AS unit
                        FROM measurement_batches
                        WHERE machine_id = ?
                          AND measured_at >= ?
                          AND jsonb_typeof(measurements -> ? -> 'value') = 'number'
                        """,
                (resultSet, rowNumber) -> new MinMax(
                        resultSet.getObject("min_value", Double.class),
                        resultSet.getObject("max_value", Double.class),
                        resultSet.getString("unit")
                ),
                metricKey, metricKey, metricKey, machineId, toUtc(since), metricKey
        );
    }

    /** The door metric this machine reports, judged from its latest reading. */
    public Optional<String> findDoorKey(String machineId) {
        List<String> keys = jdbcTemplate.query("""
                        SELECT key
                        FROM (
                            SELECT measurements
                            FROM measurement_batches
                            WHERE machine_id = ?
                            ORDER BY measured_at DESC
                            LIMIT 1
                        ) latest,
                        LATERAL jsonb_object_keys(latest.measurements) AS key
                        """,
                (resultSet, rowNumber) -> resultSet.getString("key"),
                machineId
        );
        return DOOR_KEYS.stream().filter(keys::contains).findFirst();
    }

    /**
     * Door openings since {@code since}, oldest first. A door counts as open when its value is
     * {@code true} or {@code "OPEN"}. An opening ends at the first reading with the door closed,
     * or at its last reading when the data stops for longer than {@link #DATA_GAP}.
     */
    public List<DoorOpening> findDoorOpenings(String machineId, String doorKey, Instant since) {
        return jdbcTemplate.query("""
                        WITH readings AS (
                            SELECT measured_at,
                                   (measurements -> ? -> 'value' = 'true'::jsonb
                                    OR measurements -> ? ->> 'value' = 'OPEN') AS is_open
                            FROM measurement_batches
                            WHERE machine_id = ?
                              AND measured_at >= ?
                              AND (measurements -> ?) IS NOT NULL
                        ),
                        changes AS (
                            SELECT measured_at, is_open,
                                   CASE WHEN is_open IS DISTINCT FROM LAG(is_open) OVER w
                                          OR measured_at - LAG(measured_at) OVER w > ?::interval
                                        THEN 1 ELSE 0 END AS changed
                            FROM readings
                            WINDOW w AS (ORDER BY measured_at)
                        ),
                        grouped AS (
                            SELECT measured_at, is_open,
                                   SUM(changed) OVER (ORDER BY measured_at) AS run
                            FROM changes
                        ),
                        runs AS (
                            SELECT run, BOOL_AND(is_open) AS is_open,
                                   MIN(measured_at) AS started_at, MAX(measured_at) AS last_at
                            FROM grouped
                            GROUP BY run
                        ),
                        episodes AS (
                            SELECT is_open, started_at, last_at,
                                   LEAD(started_at) OVER (ORDER BY started_at) AS next_started_at
                            FROM runs
                        )
                        SELECT started_at,
                               -- After a gap in the data the true closing time is unknown; the
                               -- opening is taken to end at its last reading.
                               CASE WHEN next_started_at IS NULL THEN NULL
                                    WHEN next_started_at - last_at > ?::interval THEN last_at
                                    ELSE next_started_at END AS ended_at
                        FROM episodes
                        WHERE is_open
                        ORDER BY started_at
                        """,
                (resultSet, rowNumber) -> {
                    Timestamp ended = resultSet.getTimestamp("ended_at");
                    return new DoorOpening(
                            resultSet.getTimestamp("started_at").toInstant(),
                            ended == null ? null : ended.toInstant()
                    );
                },
                doorKey, doorKey, machineId, toUtc(since), doorKey, DATA_GAP, DATA_GAP
        );
    }

    private static OffsetDateTime toUtc(Instant instant) {
        return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }
}
