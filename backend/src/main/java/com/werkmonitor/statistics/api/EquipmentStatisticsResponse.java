package com.werkmonitor.statistics.api;

import java.time.Instant;

/**
 * Counters like those on a ULT freezer's own status screen: door openings, temperature extremes
 * since the last reset and over 24 hours.
 *
 * @param since   start of the "since reset" period: the last reset, or null if never reset
 *                (then all stored readings count)
 * @param door    null when the machine reports no door state
 */
public record EquipmentStatisticsResponse(
        String machineId,
        Instant since,
        String resetBy,
        String resetComment,
        Temperature temperature,
        Door door
) {
    /** Lowest and highest value of the main temperature; null values mean no readings. */
    public record Temperature(
            String metricKey,
            String unit,
            Double minSinceReset,
            Double maxSinceReset,
            Double min24h,
            Double max24h
    ) {
    }

    /**
     * @param lastOpenSeconds    duration of the most recent completed opening
     * @param averageOpenSeconds average duration of completed openings
     * @param openSince          start of the current opening, or null when the door is closed
     */
    public record Door(
            String metricKey,
            int openingCount,
            Long lastOpenSeconds,
            Long averageOpenSeconds,
            Long longestOpenSeconds,
            boolean currentlyOpen,
            Instant openSince
    ) {
    }
}
