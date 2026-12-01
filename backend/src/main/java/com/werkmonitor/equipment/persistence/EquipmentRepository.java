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
}
