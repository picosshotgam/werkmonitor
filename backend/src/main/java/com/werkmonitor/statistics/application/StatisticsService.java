package com.werkmonitor.statistics.application;

import com.werkmonitor.statistics.api.EquipmentStatisticsResponse;
import com.werkmonitor.statistics.persistence.StatisticsRepository;
import com.werkmonitor.statistics.persistence.StatisticsRepository.DoorOpening;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;

@Service
public class StatisticsService {

    private static final Pattern METRIC_KEY = Pattern.compile("[A-Za-z][A-Za-z0-9_]{0,99}");
    private static final Duration DAY = Duration.ofHours(24);

    private final StatisticsRepository repository;

    public StatisticsService(StatisticsRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public EquipmentStatisticsResponse statistics(String machineId, String metricKey) {
        requireValid(machineId, metricKey);
        return load(machineId, metricKey);
    }

    @Transactional
    public EquipmentStatisticsResponse reset(String machineId, String metricKey, String resetBy, String comment) {
        requireValid(machineId, metricKey);
        String note = comment == null || comment.isBlank() ? null : comment.strip();
        repository.insertReset(machineId, Instant.now(), resetBy.strip(), note);
        return load(machineId, metricKey);
    }

    private EquipmentStatisticsResponse load(String machineId, String metricKey) {
        var reset = repository.findLatestReset(machineId);
        Instant since = reset.map(StatisticsRepository.ResetRecord::resetAt).orElse(Instant.EPOCH);
        Instant dayAgo = Instant.now().minus(DAY);

        var sinceReset = repository.findMinMax(machineId, metricKey, since);
        var lastDay = repository.findMinMax(machineId, metricKey, dayAgo);
        var temperature = new EquipmentStatisticsResponse.Temperature(
                metricKey,
                sinceReset.unit() != null ? sinceReset.unit() : lastDay.unit(),
                sinceReset.min(),
                sinceReset.max(),
                lastDay.min(),
                lastDay.max()
        );

        EquipmentStatisticsResponse.Door door = repository.findDoorKey(machineId)
                .map(doorKey -> doorStatistics(machineId, doorKey, since))
                .orElse(null);

        return new EquipmentStatisticsResponse(
                machineId,
                reset.map(StatisticsRepository.ResetRecord::resetAt).orElse(null),
                reset.map(StatisticsRepository.ResetRecord::resetBy).orElse(null),
                reset.map(StatisticsRepository.ResetRecord::comment).orElse(null),
                temperature,
                door
        );
    }

    private EquipmentStatisticsResponse.Door doorStatistics(String machineId, String doorKey, Instant since) {
        List<DoorOpening> openings = repository.findDoorOpenings(machineId, doorKey, since);
        List<Long> completed = openings.stream()
                .filter(opening -> opening.closedAt() != null)
                .map(opening -> Duration.between(opening.openedAt(), opening.closedAt()).toSeconds())
                .toList();
        DoorOpening latest = openings.isEmpty() ? null : openings.get(openings.size() - 1);
        boolean open = latest != null && latest.closedAt() == null;

        return new EquipmentStatisticsResponse.Door(
                doorKey,
                openings.size(),
                completed.isEmpty() ? null : completed.get(completed.size() - 1),
                completed.isEmpty() ? null : Math.round(completed.stream().mapToLong(Long::longValue).average().orElse(0)),
                completed.stream().mapToLong(Long::longValue).max().stream().boxed().findFirst().orElse(null),
                open,
                open ? latest.openedAt() : null
        );
    }

    private void requireValid(String machineId, String metricKey) {
        if (!METRIC_KEY.matcher(metricKey).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid metric key.");
        }
        if (!repository.machineExists(machineId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Machine is not registered.");
        }
    }
}
