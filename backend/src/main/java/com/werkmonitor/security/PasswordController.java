package com.werkmonitor.security;

import com.werkmonitor.audit.AuditLogRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;

/** A logged-in person changes their own password; the current password is required (OWASP). */
@RestController
public class PasswordController {

    public record ChangeRequest(@NotBlank String currentPassword, @NotBlank String newPassword) {
    }

    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final AuditLogRepository auditLog;

    public PasswordController(AppUserRepository users, PasswordEncoder passwordEncoder, AuditLogRepository auditLog) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.auditLog = auditLog;
    }

    @PostMapping("/api/v1/auth/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void change(@Valid @RequestBody ChangeRequest request, Principal principal) {
        AppUserRepository.AppUser user = users.find(principal.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        if (!passwordEncoder.matches(request.currentPassword(), user.passwordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The current password is wrong.");
        }
        if (request.newPassword().equals(request.currentPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a new password, not the current one.");
        }
        PasswordPolicy.check(user.username(), request.newPassword());
        users.setPassword(user.username(), passwordEncoder.encode(request.newPassword()), false);
        auditLog.record(user.username(), "PASSWORD_CHANGED", null, null);
    }
}
