package com.werkmonitor.measurement.persistence;

import com.werkmonitor.measurement.api.MeasurementRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

@Repository
public class MeasurementRepository {

    private final JdbcTemplate jdbcTemplate;

    public MeasurementRepository(JdbcTemplate jdbcTemplate) {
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

    public boolean insert(
            UUID measurementId,
            String machineId,
            MeasurementRequest request,
            Instant receivedAt,
            String measurementsJson
    ) {
        int insertedRows = jdbcTemplate.update("""
                        INSERT INTO measurement_batches (
                            id, machine_id, sequence_number, measured_at, received_at, measurements
                        ) VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb))
                        ON CONFLICT (machine_id, sequence_number) DO NOTHING
                        """,
                measurementId,
                machineId,
                request.sequenceNumber(),
                OffsetDateTime.ofInstant(request.measuredAt(), ZoneOffset.UTC),
                OffsetDateTime.ofInstant(receivedAt, ZoneOffset.UTC),
                measurementsJson
        );
        return insertedRows == 1;
    }

    public List<MeasurementBatch> findRecentByMachineId(String machineId, int limit) {
        return jdbcTemplate.query("""
                        SELECT id, machine_id, sequence_number, measured_at, received_at,
                               measurements::text AS measurements_json
                        FROM measurement_batches
                        WHERE machine_id = ?
                        ORDER BY measured_at DESC, received_at DESC, id DESC
                        LIMIT ?
                        """,
                (resultSet, rowNumber) -> mapMeasurementBatch(resultSet),
                machineId,
                limit
        );
    }

    private MeasurementBatch mapMeasurementBatch(ResultSet resultSet) throws SQLException {
        return new MeasurementBatch(
                resultSet.getObject("id", UUID.class),
                resultSet.getString("machine_id"),
                resultSet.getLong("sequence_number"),
                resultSet.getTimestamp("measured_at").toInstant(),
                resultSet.getTimestamp("received_at").toInstant(),
                resultSet.getString("measurements_json")
        );
    }
}
