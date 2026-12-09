package com.werkmonitor.security;

import jakarta.servlet.DispatcherType;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;

import java.util.Map;

/**
 * Who may do what.
 *
 * <ul>
 *   <li><b>Viewing</b> (all GET requests and the live stream) needs a login with any role. A
 *       ward display gets its own VIEWER account, which can see but not change anything.</li>
 *   <li><b>Actions</b> need a personal login, and the role decides which ones (see
 *       V15__users_roles_and_audit_log.sql). The server takes the person from the session, never
 *       from the request body.</li>
 *   <li><b>Readings</b> from gateways need the device API key, not a login.</li>
 * </ul>
 *
 * <p>Sessions use an HttpOnly, SameSite=Strict cookie whose ID is replaced at login (no session
 * fixation); logout ends the session on the server. Actions are protected against cross-site
 * requests with a CSRF token (cookie XSRF-TOKEN, header X-XSRF-TOKEN). Sources: OWASP Session
 * Management and Authentication cheat sheets (docs/sources.md).
 */
@Configuration
public class SecurityConfig {

    static final String INTAKE_PATH = "/api/v1/machines/*/measurements";
    private static final String[] READERS = {"VIEWER", "NURSE", "TECHNICIAN", "ADMIN"};
    private static final String[] STAFF = {"NURSE", "TECHNICIAN", "ADMIN"};
    private static final String[] TECHNICAL_STAFF = {"TECHNICIAN", "ADMIN"};

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            LoginAuditHandlers handlers,
            AppUserRepository users,
            @Value("${werkmonitor.intake.api-key}") String intakeApiKey
    ) throws Exception {
        http
                .csrf(csrf -> csrf.spa().ignoringRequestMatchers(INTAKE_PATH))
                // Never send this site's addresses to other sites (OWASP Forgot Password Cheat Sheet).
                .headers(headers -> headers.referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.NO_REFERRER)))
                .addFilterBefore(new DeviceApiKeyFilter(intakeApiKey), AuthorizationFilter.class)
                .addFilterBefore(new CurrentUserFilter(users), AuthorizationFilter.class)
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ERROR, DispatcherType.ASYNC).permitAll()
                        .requestMatchers(HttpMethod.POST, INTAKE_PATH).hasRole("DEVICE")
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/me", "/actuator/health").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/activation", "/api/v1/auth/activation/check").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/password").hasAnyRole("VIEWER", "NURSE", "TECHNICIAN", "ADMIN", "PASSWORD_CHANGE")
                        .requestMatchers(HttpMethod.POST, "/api/v1/incidents/*/acknowledge").hasAnyRole(STAFF)
                        .requestMatchers(HttpMethod.POST, "/api/v1/equipment/*/statistics/reset").hasAnyRole(TECHNICAL_STAFF)
                        .requestMatchers(HttpMethod.POST, "/api/v1/equipment/*/maintenance",
                                "/api/v1/equipment/*/maintenance/end").hasAnyRole(TECHNICAL_STAFF)
                        .requestMatchers(HttpMethod.POST, "/api/v1/equipment").hasRole("ADMIN")
                        // The audit log names people and their reasons: staff only.
                        .requestMatchers(HttpMethod.GET, "/api/v1/equipment/*/audit-log").hasAnyRole(STAFF)
                        // Seeing machines, readings and alarms (and the live stream) needs a login.
                        .requestMatchers(HttpMethod.GET, "/api/**").hasAnyRole(READERS)
                        // Anything not listed is refused (deny by default, OWASP Authorization Cheat Sheet).
                        .anyRequest().denyAll())
                .formLogin(form -> form
                        .loginProcessingUrl("/api/v1/auth/login")
                        .successHandler(handlers)
                        .failureHandler(handlers)
                        .permitAll())
                .logout(logout -> logout
                        .logoutUrl("/api/v1/auth/logout")
                        .logoutSuccessHandler(handlers))
                .httpBasic(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .exceptionHandling(errors -> errors.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)));
        return http.build();
    }

    /**
     * Argon2id with the OWASP minimum: 19 MiB memory, 2 iterations, parallelism 1 (16-byte salt,
     * 32-byte hash). Hashes carry an "{argon2}" prefix so the settings can be raised later.
     */
    @Bean
    PasswordEncoder passwordEncoder() {
        return new DelegatingPasswordEncoder("argon2",
                Map.of("argon2", new Argon2PasswordEncoder(16, 32, 1, 19456, 2)));
    }
}
