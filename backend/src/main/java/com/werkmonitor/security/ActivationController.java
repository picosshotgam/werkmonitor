package com.werkmonitor.security;

import com.werkmonitor.audit.AuditLogRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;

/**
 * The person opens their activation link and chooses their own password. Open to everyone (the
 * code is the proof), so the answer for a wrong, used or expired code is always the same.
 * The code travels in the request body, never in a URL, so it does not end up in server logs.
 */
@RestController
public class ActivationController {

    static final String INVALID = "This activation link is not valid. It may have been used already or have expired. Ask an administrator for a new link.";

    public record CheckRequest(@NotBlank @Size(max = 100) String code) {
    }

    public record CheckResponse(String username, String displayName) {
    }

    public record ActivateRequest(@NotBlank @Size(max = 100) String code, @NotBlank String newPassword) {
    }

    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final AuditLogRepository auditLog;

    public ActivationController(AppUserRepository users, PasswordEncoder passwordEncoder, AuditLogRepository auditLog) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.auditLog = auditLog;
    }

    /** Shows whose account the link is for, before the person chooses a password. */
    @PostMapping("/api/v1/auth/activation/check")
    public CheckResponse check(@Valid @RequestBody CheckRequest request) {
        AppUserRepository.AppUser user = valid(request.code());
        return new CheckResponse(user.username(), user.displayName());
    }

    @PostMapping("/api/v1/auth/activation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void activate(@Valid @RequestBody ActivateRequest request) {
        AppUserRepository.AppUser user = valid(request.code());
        PasswordPolicy.check(user.username(), request.newPassword());
        // Uses the code up: only succeeds if it is still stored and not expired.
        if (!users.activate(ActivationCodes.hash(request.code()), passwordEncoder.encode(request.newPassword()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID);
        }
        auditLog.record(user.username(), "ACCOUNT_ACTIVATED", null, "own password chosen via activation link");
    }

    private AppUserRepository.AppUser valid(String code) {
        return users.findByActivationCodeHash(ActivationCodes.hash(code))
                .filter(user -> user.enabled() && user.activationExpiresAt() != null
                        && user.activationExpiresAt().isAfter(Instant.now()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID));
    }
}
