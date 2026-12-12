package com.werkmonitor.security;

import com.werkmonitor.audit.AuditLogRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.security.web.authentication.logout.LogoutSuccessHandler;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;

/**
 * JSON answers for login and logout, plus the lockout and the audit trail.
 *
 * <p>A failed login always gets the same message, whether the user does not exist, the password
 * is wrong or the account is locked, so nobody can find out which accounts exist (OWASP
 * Authentication Cheat Sheet). After too many wrong passwords in a row the account is locked for a
 * while; both numbers are settings.
 */
@Component
public class LoginAuditHandlers implements AuthenticationSuccessHandler, AuthenticationFailureHandler, LogoutSuccessHandler {

    static final String GENERIC_FAILURE = "Invalid username or password.";

    private final AppUserRepository users;
    private final AuditLogRepository auditLog;
    private final ObjectMapper objectMapper;
    private final int maxFailedAttempts;
    private final Duration lockDuration;

    public LoginAuditHandlers(
            AppUserRepository users,
            AuditLogRepository auditLog,
            ObjectMapper objectMapper,
            @Value("${werkmonitor.security.max-failed-logins:5}") int maxFailedAttempts,
            @Value("${werkmonitor.security.lock-duration:PT10M}") Duration lockDuration
    ) {
        this.users = users;
        this.auditLog = auditLog;
        this.objectMapper = objectMapper;
        this.maxFailedAttempts = maxFailedAttempts;
        this.lockDuration = lockDuration;
    }

    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response, Authentication authentication)
            throws IOException {
        String username = authentication.getName();
        users.recordSuccess(username);
        auditLog.record(username, "LOGIN", null, null);
        writeJson(response, HttpServletResponse.SC_OK, CurrentUserResponse.of(users.find(username).orElseThrow()));
    }

    @Override
    public void onAuthenticationFailure(HttpServletRequest request, HttpServletResponse response, AuthenticationException exception)
            throws IOException {
        String username = String.valueOf(request.getParameter("username")).strip();
        boolean known = users.find(username).isPresent();
        if (known && exception instanceof BadCredentialsException) {
            int failures = users.recordFailure(username);
            if (failures >= maxFailedAttempts) {
                users.lock(username, Instant.now().plus(lockDuration));
                auditLog.record(username, "ACCOUNT_LOCKED", null,
                        failures + " wrong passwords in a row; locked for " + lockDuration.toMinutes() + " min.");
            }
        }
        auditLog.record(known ? username : "unknown user", "LOGIN_FAILED", null,
                known ? exception.getClass().getSimpleName() : null);
        writeJson(response, HttpServletResponse.SC_UNAUTHORIZED, Map.of("message", GENERIC_FAILURE));
    }

    @Override
    public void onLogoutSuccess(HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
        if (authentication != null) {
            auditLog.record(authentication.getName(), "LOGOUT", null, null);
        }
        response.setStatus(HttpServletResponse.SC_NO_CONTENT);
    }

    private void writeJson(HttpServletResponse response, int status, Object body) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        objectMapper.writeValue(response.getOutputStream(), body);
    }
}
