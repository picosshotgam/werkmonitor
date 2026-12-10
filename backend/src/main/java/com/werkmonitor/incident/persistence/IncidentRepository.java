package com.werkmonitor.incident.persistence;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public class IncidentRepository {

    /** Which incidents an alert list contains. */
    public enum AlertFilter {
        /** The condition is still outside the limit. */
        ACTIVE,
        /** Active, or back to normal but not acknowledged yet: everything that needs attention. */
        OPEN,
        /** Every incident. */
        ALL
    }

    private static final String RULE_COLUMNS = """
            id, machine_id, name, metric_key, comparison_operator, reference_metric_key, match_value, threshold_value, unit,
            severity, last_evaluated_at, alarm_delay_seconds, clear_delay_seconds, deadband,
            pending_breach_since, pending_breach_value, pending_clear_since, condition_metric_key, condition_operator, condition_value
            """;

    private static final String INCIDENT_COLUMNS = """
            i.id, r.name AS rule_name, r.metric_key, r.comparison_operator, r.reference_metric_key, r.match_value, r.threshold_value,
            r.unit, r.severity, i.status, i.trigger_value, i.latest_value, i.peak_value,
            i.condition_started_at, i.opened_at, i.updated_at, i.resolved_at,
            i.acknowledged_at, i.acknowledged_by, i.acknowledgement_comment, i.notification_level
            """;

    private final JdbcTemplate jdbcTemplate;

    public IncidentRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public boolean machineExists(String machineId) {
        Boolean exists = jdbcTemplate.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM equipment WHERE machine_id = ?)",
                Boolean.class,
                machineId
        );
        return Boolean.TRUE.equals(exists);
    }

    public List<IncidentRule> findEnabledRulesByMachineId(String machineId) {
        return jdbcTemplate.query(
                "SELECT " + RULE_COLUMNS + " FROM incident_rules WHERE machine_id = ? AND enabled = TRUE ORDER BY id",
                (resultSet, rowNumber) -> mapIncidentRule(resultSet),
                machineId
        );
    }

    public List<IncidentRule> findEnabledRulesByMachineIdForUpdate(String machineId) {
        return jdbcTemplate.query(
                "SELECT " + RULE_COLUMNS
                        + " FROM incident_rules WHERE machine_id = ? AND enabled = TRUE ORDER BY id FOR UPDATE",
                (resultSet, rowNumber) -> mapIncidentRule(resultSet),
                machineId
        );
    }

    public Optional<UUID> findActiveIncidentId(UUID ruleId) {
        List<UUID> activeIncidentIds = jdbcTemplate.query("""
                        SELECT id
                        FROM incidents
                        WHERE rule_id = ? AND status = 'ACTIVE'
                        """,
                (resultSet, rowNumber) -> resultSet.getObject("id", UUID.class),
                ruleId
        );
        return activeIncidentIds.stream().findFirst();
    }

    public void openIncident(
            UUID incidentId,
            UUID ruleId,
            double triggerValue,
            double peakValue,
            double latestValue,
            Instant conditionStartedAt,
            Instant openedAt
    ) {
        jdbcTemplate.update("""
                        INSERT INTO incidents (
                            id, rule_id, status, trigger_value, latest_value, peak_value,
                            condition_started_at, opened_at, updated_at
                        ) VALUES (?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?)
                        """,
                incidentId,
                ruleId,
                triggerValue,
                latestValue,
                peakValue,
                toUtc(conditionStartedAt),
                toUtc(openedAt),
                toUtc(openedAt)
        );
    }

    /**
     * Stores the latest value of an open incident and keeps its worst value.
     *
     * @param higherIsWorse true for "greater than" rules, false for "less than" rules
     */
    public void updateActiveIncident(UUID incidentId, double value, Instant measuredAt, IncidentRule.Worse worse) {
        String peak = switch (worse) {
            case HIGHER, MATCH -> "GREATEST(peak_value, ?)";
            case LOWER -> "LEAST(peak_value, ?)";
            case FURTHER_FROM_ZERO -> "CASE WHEN ABS(?) > ABS(peak_value) THEN ? ELSE peak_value END";
        };
        Object[] parameters = worse == IncidentRule.Worse.FURTHER_FROM_ZERO
                ? new Object[] {value, toUtc(measuredAt), value, value, incidentId}
                : new Object[] {value, toUtc(measuredAt), value, incidentId};
        jdbcTemplate.update(
                "UPDATE incidents SET latest_value = ?, updated_at = ?, peak_value = " + peak
                        + " WHERE id = ? AND status = 'ACTIVE'",
                parameters
        );
    }

    public void resolveIncident(UUID incidentId, double value, Instant resolvedAt) {
        jdbcTemplate.update("""
                        UPDATE incidents
                        SET status = 'RESOLVED', latest_value = ?, updated_at = ?, resolved_at = ?
                        WHERE id = ? AND status = 'ACTIVE'
                        """,
                value,
                toUtc(resolvedAt),
                toUtc(resolvedAt),
                incidentId
        );
    }

    /** Resolves an incident without changing its latest value (no-data alarms: the gap length stays). */
    public void resolveIncidentKeepingValue(UUID incidentId, Instant resolvedAt) {
        jdbcTemplate.update("""
                        UPDATE incidents
                        SET status = 'RESOLVED', updated_at = ?, resolved_at = ?
                        WHERE id = ? AND status = 'ACTIVE'
                        """,
                toUtc(resolvedAt),
                toUtc(resolvedAt),
                incidentId
        );
    }

    /** Enabled no-data rules of all machines. */
    public List<IncidentRule> findEnabledNoDataRules() {
        return jdbcTemplate.query(
                "SELECT " + RULE_COLUMNS + " FROM incident_rules WHERE comparison_operator = 'NO_DATA' AND enabled = TRUE ORDER BY id",
                (resultSet, rowNumber) -> mapIncidentRule(resultSet)
        );
    }

    /** Locks one rule, so the no-data check and incoming readings never change it at the same time. */
    public Optional<IncidentRule> lockEnabledRule(UUID ruleId) {
        return jdbcTemplate.query(
                "SELECT " + RULE_COLUMNS + " FROM incident_rules WHERE id = ? AND enabled = TRUE FOR UPDATE",
                (resultSet, rowNumber) -> mapIncidentRule(resultSet),
                ruleId
        ).stream().findFirst();
    }

    /** When the backend last received a reading from the machine (server clock), if ever. */
    public Optional<Instant> findLastReceivedAt(String machineId) {
        return jdbcTemplate.query(
                "SELECT received_at FROM measurement_batches WHERE machine_id = ? ORDER BY received_at DESC LIMIT 1",
                (resultSet, rowNumber) -> toInstant(resultSet, "received_at"),
                machineId
        ).stream().findFirst();
    }

    /** Stores the rule's delay state together with the time of the reading just evaluated. */
    public void updateRuleState(
            UUID ruleId,
            Instant evaluatedAt,
            Instant pendingBreachSince,
            Double pendingBreachValue,
            Instant pendingClearSince
    ) {
        jdbcTemplate.update("""
                        UPDATE incident_rules
                        SET last_evaluated_at = ?, pending_breach_since = ?, pending_breach_value = ?,
                            pending_clear_since = ?
                        WHERE id = ?
                        """,
                toUtc(evaluatedAt),
                toUtcOrNull(pendingBreachSince),
                pendingBreachValue,
                toUtcOrNull(pendingClearSince),
                ruleId
        );
    }

    /** Sets the acknowledgement once; returns false if the incident was already acknowledged. */
    public boolean acknowledgeIncident(UUID incidentId, Instant acknowledgedAt, String acknowledgedBy, String comment) {
        int updated = jdbcTemplate.update("""
                        UPDATE incidents
                        SET acknowledged_at = ?, acknowledged_by = ?, acknowledgement_comment = ?
                        WHERE id = ? AND acknowledged_at IS NULL
                        """,
                toUtc(acknowledgedAt),
                acknowledgedBy,
                comment,
                incidentId
        );
        return updated == 1;
    }

    public boolean incidentExists(UUID incidentId) {
        Boolean exists = jdbcTemplate.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM incidents WHERE id = ?)",
                Boolean.class,
                incidentId
        );
        return Boolean.TRUE.equals(exists);
    }

    public void insertEvent(
            UUID incidentId,
            String eventType,
            Instant occurredAt,
            String actor,
            Double value,
            String comment
    ) {
        jdbcTemplate.update("""
                        INSERT INTO incident_events (id, incident_id, event_type, occurred_at, actor, value, comment)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                UUID.randomUUID(),
                incidentId,
                eventType,
                toUtc(occurredAt),
                actor,
                value,
                comment
        );
    }

    public List<IncidentEventRecord> findEvents(UUID incidentId) {
        return jdbcTemplate.query("""
                        SELECT id, incident_id, event_type, occurred_at, recorded_at, actor, value, comment
                        FROM incident_events
                        WHERE incident_id = ?
                        ORDER BY occurred_at, recorded_at
                        """,
                (resultSet, rowNumber) -> new IncidentEventRecord(
                        resultSet.getObject("id", UUID.class),
                        resultSet.getObject("incident_id", UUID.class),
                        resultSet.getString("event_type"),
                        toInstant(resultSet, "occurred_at"),
                        toInstant(resultSet, "recorded_at"),
                        resultSet.getString("actor"),
                        resultSet.getObject("value", Double.class),
                        resultSet.getString("comment")
                ),
                incidentId
        );
    }

    public List<IncidentRecord> findRecentByMachineId(String machineId, int limit) {
        return jdbcTemplate.query(
                "SELECT " + INCIDENT_COLUMNS + """
                        FROM incidents i
                        JOIN incident_rules r ON r.id = i.rule_id
                        WHERE r.machine_id = ?
                        ORDER BY CASE WHEN i.status = 'ACTIVE' THEN 0 ELSE 1 END,
                                 i.opened_at DESC
                        LIMIT ?
                        """,
                (resultSet, rowNumber) -> mapIncidentRecord(resultSet),
                machineId,
                limit
        );
    }

    /**
     * Incidents across all machines: active first, then unacknowledged, then newest first.
     */
    public List<AlertRecord> findRecentAlerts(AlertFilter filter, int limit, int offset) {
        String where = alertWhere(filter);
        return jdbcTemplate.query(
                "SELECT r.machine_id, e.display_name, " + INCIDENT_COLUMNS + """
                        FROM incidents i
                        JOIN incident_rules r ON r.id = i.rule_id
                        JOIN equipment e ON e.machine_id = r.machine_id
                        """ + where + """

                        ORDER BY CASE WHEN i.status = 'ACTIVE' THEN 0 ELSE 1 END,
                                 CASE WHEN i.acknowledged_at IS NULL THEN 0 ELSE 1 END,
                                 CASE WHEN r.severity = 'CRITICAL' THEN 0 ELSE 1 END,
                                 i.opened_at DESC, i.id
                        LIMIT ? OFFSET ?
                        """,
                (resultSet, rowNumber) -> mapAlertRecord(resultSet),
                limit,
                offset
        );
    }

    /** How many incidents match the filter, for paging. */
    public long countAlerts(AlertFilter filter) {
        Long count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM incidents i " + alertWhere(filter), Long.class);
        return count == null ? 0 : count;
    }

    private static String alertWhere(AlertFilter filter) {
        return switch (filter) {
            case ACTIVE -> "WHERE i.status = 'ACTIVE'";
            case OPEN -> "WHERE (i.status = 'ACTIVE' OR i.acknowledged_at IS NULL)";
            case ALL -> "";
        };
    }

    public Optional<AlertRecord> findAlert(UUID incidentId) {
        return jdbcTemplate.query(
                "SELECT r.machine_id, e.display_name, " + INCIDENT_COLUMNS + """
                        FROM incidents i
                        JOIN incident_rules r ON r.id = i.rule_id
                        JOIN equipment e ON e.machine_id = r.machine_id
                        WHERE i.id = ?
                        """,
                (resultSet, rowNumber) -> mapAlertRecord(resultSet),
                incidentId
        ).stream().findFirst();
    }

    public long countActiveByMachineId(String machineId) {
        Long count = jdbcTemplate.queryForObject("""
                        SELECT COUNT(*)
                        FROM incidents i
                        JOIN incident_rules r ON r.id = i.rule_id
                        WHERE r.machine_id = ? AND i.status = 'ACTIVE'
                        """,
                Long.class,
                machineId
        );
        return count == null ? 0 : count;
    }

    private IncidentRule mapIncidentRule(ResultSet resultSet) throws SQLException {
        return new IncidentRule(
                resultSet.getObject("id", UUID.class),
                resultSet.getString("machine_id"),
                resultSet.getString("name"),
                resultSet.getString("metric_key"),
                resultSet.getString("comparison_operator"),
                resultSet.getString("reference_metric_key"),
                resultSet.getString("match_value"),
                resultSet.getDouble("threshold_value"),
                resultSet.getString("unit"),
                resultSet.getString("severity"),
                toInstant(resultSet, "last_evaluated_at"),
                resultSet.getInt("alarm_delay_seconds"),
                resultSet.getInt("clear_delay_seconds"),
                resultSet.getDouble("deadband"),
                toInstant(resultSet, "pending_breach_since"),
                resultSet.getObject("pending_breach_value", Double.class),
                toInstant(resultSet, "pending_clear_since"),
                resultSet.getString("condition_metric_key"),
                resultSet.getString("condition_operator"),
                resultSet.getString("condition_value")
        );
    }

    private AlertRecord mapAlertRecord(ResultSet resultSet) throws SQLException {
        return new AlertRecord(
                resultSet.getString("machine_id"),
                resultSet.getString("display_name"),
                mapIncidentRecord(resultSet)
        );
    }

    private IncidentRecord mapIncidentRecord(ResultSet resultSet) throws SQLException {
        return new IncidentRecord(
                resultSet.getObject("id", UUID.class),
                resultSet.getString("rule_name"),
                resultSet.getString("metric_key"),
                resultSet.getString("comparison_operator"),
                resultSet.getString("reference_metric_key"),
                resultSet.getString("match_value"),
                resultSet.getDouble("threshold_value"),
                resultSet.getString("unit"),
                resultSet.getString("severity"),
                resultSet.getString("status"),
                resultSet.getDouble("trigger_value"),
                resultSet.getDouble("latest_value"),
                resultSet.getDouble("peak_value"),
                toInstant(resultSet, "condition_started_at"),
                toInstant(resultSet, "opened_at"),
                toInstant(resultSet, "updated_at"),
                toInstant(resultSet, "resolved_at"),
                toInstant(resultSet, "acknowledged_at"),
                resultSet.getString("acknowledged_by"),
                resultSet.getString("acknowledgement_comment"),
                resultSet.getInt("notification_level")
        );
    }

    private Instant toInstant(ResultSet resultSet, String column) throws SQLException {
        Timestamp timestamp = resultSet.getTimestamp(column);
        return timestamp == null ? null : timestamp.toInstant();
    }

    private OffsetDateTime toUtc(Instant instant) {
        return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }

    private OffsetDateTime toUtcOrNull(Instant instant) {
        return instant == null ? null : toUtc(instant);
    }
}
