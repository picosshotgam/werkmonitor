package com.werkmonitor.incident.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * What was checked or done. Who acknowledges is taken from the login session; a name sent in the
 * request is ignored.
 */
public record AcknowledgeRequest(
        @NotBlank @Size(max = 500) String comment
) {
}
