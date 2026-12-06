package com.werkmonitor.statistics.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Who resets the counters. There is no login yet, so the name is recorded as typed. */
public record StatisticsResetRequest(
        @NotBlank @Size(max = 100) String resetBy,
        @Size(max = 500) String comment
) {
}
