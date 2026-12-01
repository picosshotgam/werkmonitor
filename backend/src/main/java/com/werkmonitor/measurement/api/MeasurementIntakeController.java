package com.werkmonitor.measurement.api;

import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.werkmonitor.measurement.application.MeasurementIntakeService;

@RestController
@RequestMapping("/api/v1/machines")
public class MeasurementIntakeController {

    private final MeasurementIntakeService measurementIntakeService;

    public MeasurementIntakeController(MeasurementIntakeService measurementIntakeService) {
        this.measurementIntakeService = measurementIntakeService;
    }

    @PostMapping("/{machineId}/measurements")
    public MeasurementIntakeResponse receiveMeasurement(
            @PathVariable String machineId,
            @Valid @RequestBody MeasurementRequest request
    ) {
        return measurementIntakeService.receive(machineId, request);
    }
}
