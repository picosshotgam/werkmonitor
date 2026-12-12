package com.werkmonitor.statistics.api;

import java.security.Principal;
import com.werkmonitor.statistics.application.StatisticsService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/equipment/{machineId}/statistics")
public class StatisticsController {

    private final StatisticsService statisticsService;

    public StatisticsController(StatisticsService statisticsService) {
        this.statisticsService = statisticsService;
    }

    /**
     * @param metric the machine's main temperature metric, e.g. {@code chamberTemperature}
     */
    @GetMapping
    public EquipmentStatisticsResponse statistics(
            @PathVariable("machineId") String machineId,
            @RequestParam(name = "metric") String metric
    ) {
        return statisticsService.statistics(machineId, metric);
    }

    /** Starts a new counting period. Earlier readings stay stored; only the counters restart. */
    @PostMapping("/reset")
    public EquipmentStatisticsResponse reset(
            @PathVariable("machineId") String machineId,
            @RequestParam(name = "metric") String metric,
            @Valid @RequestBody StatisticsResetRequest request,
            Principal user
    ) {
        return statisticsService.reset(machineId, metric, user.getName(), request.comment());
    }
}
