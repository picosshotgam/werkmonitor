package com.werkmonitor.statistics.api;

import jakarta.validation.constraints.Size;

/** Why the counters are reset. Who resets them is taken from the login session. */
public record StatisticsResetRequest(
        @Size(max = 500) String comment
) {
}
