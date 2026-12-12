package com.werkmonitor.security;

import com.werkmonitor.audit.AuditLogRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Account and role management, for administrators only (see SecurityConfig). Every change is
 * written to the audit log. New accounts and password resets get a one-time activation link, so the
 * administrator never knows anyone's password. Used accounts are disabled, not deleted. Rules that keep the system usable:
 * an administrator cannot disable or demote their own account, and the last active administrator
 * cannot be removed.
 */
@RestController
public class UserAdminController {

    static final String ROLES = "VIEWER|NURSE|TECHNICIAN|ADMIN";

    public record UserResponse(
            String username, String displayName, String role, boolean enabled,
            boolean locked, boolean mustChangePassword, Instant lastLoginAt, Instant activationExpiresAt
    ) {
        static UserResponse of(AppUserRepository.AppUser user) {
            return new UserResponse(user.username(), user.displayName(), user.role(), user.enabled(),
                    user.lockedAt(Instant.now()), user.mustChangePassword(), user.lastLoginAt(),
                    user.activationExpiresAt());
        }
    }

    /** The code is shown to the administrator once and never stored in clear. */
    public record ActivationResponse(UserResponse user, String activationCode, Instant expiresAt) {
    }

    public record CreateRequest(
            @NotBlank @Size(max = 60) @Pattern(regexp = "[a-z0-9._-]+", message = "lowercase letters, digits, . _ -") String username,
            @NotBlank @Size(max = 120) String displayName,
            @NotNull @Pattern(regexp = ROLES) String role
    ) {
    }

    public record UpdateRequest(
            @NotBlank @Size(max = 120) String displayName,
            @NotNull @Pattern(regexp = ROLES) String role,
            boolean enabled
    ) {
    }

    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final AuditLogRepository auditLog;

    private final Duration activationValidity;

    public UserAdminController(AppUserRepository users, PasswordEncoder passwordEncoder, AuditLogRepository auditLog,
                               @Value("${werkmonitor.security.activation-validity}") Duration activationValidity) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.auditLog = auditLog;
        this.activationValidity = activationValidity;
    }

    @GetMapping("/api/v1/admin/users")
    public List<UserResponse> list() {
        return users.findAll().stream().map(UserResponse::of).toList();
    }

    @PostMapping("/api/v1/admin/users")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ActivationResponse create(@Valid @RequestBody CreateRequest request, Principal admin) {
        if (!users.insert(request.username(), request.displayName().strip(), request.role(), unknownPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This username already exists.");
        }
        auditLog.record(admin.getName(), "USER_CREATED", null, request.username() + " as " + request.role());
        return newActivationLink(request.username(), admin);
    }

    @PutMapping("/api/v1/admin/users/{username}")
    @Transactional
    public UserResponse update(@PathVariable("username") String username, @Valid @RequestBody UpdateRequest request, Principal admin) {
        AppUserRepository.AppUser user = existing(username);
        boolean self = username.equals(admin.getName());
        if (self && (!request.enabled() || !"ADMIN".equals(request.role()))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You cannot disable your own account or remove your own administrator role.");
        }
        boolean removesAdmin = "ADMIN".equals(user.role()) && user.enabled()
                && (!"ADMIN".equals(request.role()) || !request.enabled());
        if (removesAdmin && users.countEnabledAdmins() <= 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The last active administrator cannot be removed.");
        }
        users.update(username, request.displayName().strip(), request.role(), request.enabled());
        StringBuilder changes = new StringBuilder(username + ":");
        if (!user.role().equals(request.role())) {
            changes.append(" role ").append(user.role()).append(" -> ").append(request.role()).append(';');
        }
        if (user.enabled() != request.enabled()) {
            changes.append(request.enabled() ? " enabled;" : " disabled;");
        }
        if (!user.displayName().equals(request.displayName().strip())) {
            changes.append(" name changed;");
        }
        auditLog.record(admin.getName(), "USER_UPDATED", null, changes.toString());
        return UserResponse.of(users.find(username).orElseThrow());
    }

    /**
     * Deletes an account that has never been used (e.g. created by mistake). An account that has
     * logged in may appear in the audit trail, so it can only be disabled: deleting it would leave
     * entries that point to nobody.
     */
    @DeleteMapping("/api/v1/admin/users/{username}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@PathVariable("username") String username, Principal admin) {
        AppUserRepository.AppUser user = existing(username);
        if (username.equals(admin.getName())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You cannot delete your own account.");
        }
        if (user.lastLoginAt() != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This account has been used and appears in the audit trail. Disable it instead of deleting it.");
        }
        if ("ADMIN".equals(user.role()) && user.enabled() && users.countEnabledAdmins() <= 1) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The last active administrator cannot be removed.");
        }
        users.delete(username);
        auditLog.record(admin.getName(), "USER_DELETED", null, username + " (never used)");
    }

    /**
     * Password reset: the old password stops working at once (also unlocks the account) and the
     * person gets a new activation link to choose a new password. Any older link stops working.
     */
    @PostMapping("/api/v1/admin/users/{username}/reset-password")
    @Transactional
    public ActivationResponse resetPassword(@PathVariable("username") String username, Principal admin) {
        existing(username);
        // Would lock the administrator out of their own session: use Change password instead.
        if (username.equals(admin.getName())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Use Change password for your own account.");
        }
        return newActivationLink(username, admin);
    }

    private ActivationResponse newActivationLink(String username, Principal admin) {
        String code = ActivationCodes.newCode();
        Instant expiresAt = Instant.now().plus(activationValidity);
        users.startActivation(username, unknownPasswordHash(), ActivationCodes.hash(code), expiresAt);
        auditLog.record(admin.getName(), "ACTIVATION_LINK_CREATED", null, username + ": valid until " + expiresAt);
        return new ActivationResponse(UserResponse.of(users.find(username).orElseThrow()), code, expiresAt);
    }

    /** A hash of a random password nobody ever sees: the account cannot log in until activated. */
    private String unknownPasswordHash() {
        return passwordEncoder.encode(ActivationCodes.newCode());
    }

    @PostMapping("/api/v1/admin/users/{username}/unlock")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void unlock(@PathVariable("username") String username, Principal admin) {
        existing(username);
        users.recordSuccessWithoutLogin(username);
        auditLog.record(admin.getName(), "USER_UNLOCKED", null, username);
    }

    private AppUserRepository.AppUser existing(String username) {
        return users.find(username).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found."));
    }
}
