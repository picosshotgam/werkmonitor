package com.werkmonitor.equipment.persistence;

import com.werkmonitor.equipment.api.EquipmentRegistrationRequest;
import com.werkmonitor.equipment.api.EquipmentResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class EquipmentRepository {

    private final JdbcTemplate jdbcTemplate;

    public EquipmentRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public boolean insert(EquipmentRegistrationRequest request) {
        int insertedRows = jdbcTemplate.update("""
                        INSERT INTO equipment (machine_id, display_name, equipment_type)
                        VALUES (?, ?, ?)
                        ON CONFLICT (machine_id) DO NOTHING
                        """,
                request.machineId(),
                request.displayName(),
                request.equipmentType()
        );
        return insertedRows == 1;
    }

    public List<EquipmentResponse> findAll() {
        return jdbcTemplate.query("""
                        SELECT machine_id, display_name, equipment_type
                        FROM equipment
                        ORDER BY machine_id
                        """,
                (resultSet, rowNumber) -> new EquipmentResponse(
                        resultSet.getString("machine_id"),
                        resultSet.getString("display_name"),
                        resultSet.getString("equipment_type")
                )
        );
    }

    public List<EquipmentOverviewRow> findOverview() {
        return jdbcTemplate.query("""
                        SELECT e.machine_id, e.display_name, e.equipment_type,
                               latest.id AS measurement_id,
                               latest.sequence_number,
                               latest.measured_at,
                               latest.received_at,
                               latest.measurements_json,
                               COALESCE(active.active_count, 0) AS active_incident_count
                        FROM equipment e
                        LEFT JOIN LATERAL (
                            SELECT mb.id, mb.sequence_number, mb.measured_at, mb.received_at,
                                   mb.measurements::text AS measurements_json
                            FROM measurement_batches mb
                            WHERE mb.machine_id = e.machine_id
                            ORDER BY mb.measured_at DESC, mb.received_at DESC, mb.id DESC
                            LIMIT 1
                        ) latest ON TRUE
                        LEFT JOIN LATERAL (
                            SELECT COUNT(*) AS active_count
                            FROM incidents i
                            JOIN incident_rules r ON r.id = i.rule_id
                            WHERE r.machine_id = e.machine_id AND i.status = 'ACTIVE'
                        ) active ON TRUE
                        ORDER BY e.machine_id
                        """,
                (resultSet, rowNumber) -> new EquipmentOverviewRow(
                        resultSet.getString("machine_id"),
                        resultSet.getString("display_name"),
                        resultSet.getString("equipment_type"),
                        resultSet.getObject("measurement_id", java.util.UUID.class),
                        resultSet.getObject("sequence_number", Long.class),
                        resultSet.getTimestamp("measured_at") == null
                                ? null : resultSet.getTimestamp("measured_at").toInstant(),
                        resultSet.getTimestamp("received_at") == null
                                ? null : resultSet.getTimestamp("received_at").toInstant(),
                        resultSet.getString("measurements_json"),
                        resultSet.getLong("active_incident_count")
                )
        );
    }
}
