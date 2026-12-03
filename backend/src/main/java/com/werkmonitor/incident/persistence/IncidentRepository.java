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
        return jdbcTemplate.query("""
                        SELECT id, machine_id, name, metric_key, comparison_operator,
                               threshold_value, unit, severity, last_evaluated_at
                        FROM incident_rules
                        WHERE machine_id = ? AND enabled = TRUE
                        ORDER BY id
                        """,
                (resultSet, rowNumber) -> mapIncidentRule(resultSet),
                machineId
        );
    }

    public List<IncidentRule> findEnabledRulesByMachineIdForUpdate(String machineId) {
        return jdbcTemplate.query("""
                        SELECT id, machine_id, name, metric_key, comparison_operator,
                               threshold_value, unit, severity, last_evaluated_at
                        FROM incident_rules
                        WHERE machine_id = ? AND enabled = TRUE
                        ORDER BY id
                        FOR UPDATE
                        """,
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

    public void openIncident(UUID incidentId, UUID ruleId, double value, Instant measuredAt) {
        jdbcTemplate.update("""
                        INSERT INTO incidents (
                            id, rule_id, status, trigger_value, latest_value, opened_at, updated_at
                        ) VALUES (?, ?, 'ACTIVE', ?, ?, ?, ?)
                        """,
                incidentId,
                ruleId,
                value,
                value,
                toUtc(measuredAt),
                toUtc(measuredAt)
        );
    }

    public void updateActiveIncident(UUID incidentId, double value, Instant measuredAt) {
        jdbcTemplate.update("""
                        UPDATE incidents
                        SET latest_value = ?, updated_at = ?
                        WHERE id = ? AND status = 'ACTIVE'
                        """,
                value,
                toUtc(measuredAt),
                incidentId
        );
    }

    public void resolveIncident(UUID incidentId, double value, Instant measuredAt) {
        jdbcTemplate.update("""
                        UPDATE incidents
                        SET status = 'RESOLVED', latest_value = ?, updated_at = ?, resolved_at = ?
                        WHERE id = ? AND status = 'ACTIVE'
                        """,
                value,
                toUtc(measuredAt),
                toUtc(measuredAt),
                incidentId
        );
    }

    public void markRuleEvaluated(UUID ruleId, Instant measuredAt) {
        jdbcTemplate.update("""
                        UPDATE incident_rules
                        SET last_evaluated_at = ?
                        WHERE id = ?
                        """,
                toUtc(measuredAt),
                ruleId
        );
    }

    public List<IncidentRecord> findRecentByMachineId(String machineId, int limit) {
        return jdbcTemplate.query("""
                        SELECT i.id, r.name AS rule_name, r.metric_key, r.comparison_operator,
                               r.threshold_value, r.unit, r.severity, i.status,
                               i.trigger_value, i.latest_value, i.opened_at, i.updated_at,
                               i.resolved_at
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
                resultSet.getDouble("threshold_value"),
                resultSet.getString("unit"),
                resultSet.getString("severity"),
                toInstant(resultSet, "last_evaluated_at")
        );
    }

    private IncidentRecord mapIncidentRecord(ResultSet resultSet) throws SQLException {
        return new IncidentRecord(
                resultSet.getObject("id", UUID.class),
                resultSet.getString("rule_name"),
                resultSet.getString("metric_key"),
                resultSet.getString("comparison_operator"),
                resultSet.getDouble("threshold_value"),
                resultSet.getString("unit"),
                resultSet.getString("severity"),
                resultSet.getString("status"),
                resultSet.getDouble("trigger_value"),
                resultSet.getDouble("latest_value"),
                toInstant(resultSet, "opened_at"),
                toInstant(resultSet, "updated_at"),
                toInstant(resultSet, "resolved_at")
        );
    }

    private Instant toInstant(ResultSet resultSet, String column) throws SQLException {
        Timestamp timestamp = resultSet.getTimestamp(column);
        return timestamp == null ? null : timestamp.toInstant();
    }

    private OffsetDateTime toUtc(Instant instant) {
        return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }
}
