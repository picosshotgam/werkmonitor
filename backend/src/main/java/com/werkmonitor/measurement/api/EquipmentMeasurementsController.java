package com.werkmonitor.measurement.api;

import com.werkmonitor.measurement.application.MeasurementQueryService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/equipment/{machineId}/measurements")
public class EquipmentMeasurementsController {

    private final MeasurementQueryService measurementQueryService;

    public EquipmentMeasurementsController(MeasurementQueryService measurementQueryService) {
        this.measurementQueryService = measurementQueryService;
    }

    @GetMapping
    public List<MeasurementResponse> getRecentMeasurements(
            @PathVariable("machineId") String machineId,
            @RequestParam(name = "limit", defaultValue = "50") int limit
    ) {
        return measurementQueryService.findRecent(machineId, limit);
    }
}
