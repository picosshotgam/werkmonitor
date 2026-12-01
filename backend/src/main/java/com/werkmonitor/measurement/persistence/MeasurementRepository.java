package com.werkmonitor.measurement.persistence;

import com.werkmonitor.measurement.api.MeasurementRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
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
}
