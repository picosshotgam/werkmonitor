package com.werkmonitor.incident.api;

import com.werkmonitor.incident.application.IncidentQueryService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/equipment/{machineId}")
public class IncidentController {

    private final IncidentQueryService incidentQueryService;

    public IncidentController(IncidentQueryService incidentQueryService) {
        this.incidentQueryService = incidentQueryService;
    }

    @GetMapping("/incident-rules")
    public List<IncidentRuleResponse> listRules(@PathVariable("machineId") String machineId) {
        return incidentQueryService.listEnabledRules(machineId);
    }

    @GetMapping("/incidents")
    public List<IncidentResponse> listIncidents(
            @PathVariable("machineId") String machineId,
            @RequestParam(name = "limit", defaultValue = "10") int limit
    ) {
        return incidentQueryService.listRecentIncidents(machineId, limit);
    }
}
