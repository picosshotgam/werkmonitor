package com.werkmonitor.incident.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Who acknowledges an incident, and what was checked or done.
 *
 * <p>There is no login yet, so the name is self-declared and recorded as given.
 */
public record AcknowledgeRequest(
        @NotBlank @Size(max = 100) String acknowledgedBy,
        @NotBlank @Size(max = 500) String comment
) {
}
