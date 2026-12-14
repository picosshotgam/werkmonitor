package com.werkmonitor.security;

import com.werkmonitor.audit.AuditLogRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Login and roles, with the real SecurityConfig but no database: the user accounts are mocked.
 * Roles from V15__users_roles_and_audit_log.sql: VIEWER sees, NURSE acknowledges alarms,
 * TECHNICIAN starts maintenance, ADMIN manages users.
 */
@WebMvcTest(controllers = LoginAndRolesTest.Endpoints.class)
@Import({SecurityConfig.class, LoginAuditHandlers.class, AppUserDetailsService.class, LoginAndRolesTest.Endpoints.class, LoginAndRolesTest.WebSecurity.class})
@TestPropertySource(properties = "werkmonitor.intake.api-key=test-key")
class LoginAndRolesTest {

    private static final String PASSWORD = "blue river under the old bridge";

    @Autowired
    private MockMvc mvc;
    @Autowired
    private PasswordEncoder encoder;
    @MockitoBean
    private AppUserRepository users;
    @MockitoBean
    private AuditLogRepository auditLog;

    /** Switches web security on, as the full application does. */
    @EnableWebSecurity
    static class WebSecurity {
    }

    /** Stand-ins for the real endpoints, so only the access rules are tested. */
    @RestController
    static class Endpoints {
        @GetMapping("/api/v1/admin/users")
        String users() { return "users"; }

        @GetMapping("/api/v1/equipment")
        String equipment() { return "equipment"; }

        @PostMapping("/api/v1/incidents/{id}/acknowledge")
        String acknowledge() { return "acknowledged"; }

        @PostMapping("/api/v1/equipment/{id}/maintenance")
        String maintenance() { return "maintenance"; }

        @PostMapping("/api/v1/machines/{id}/measurements")
        String measurements() { return "stored"; }
    }

    @BeforeEach
    void setUp() {
        account("viewer", "VIEWER", true, false);
        account("nurse", "NURSE", true, false);
        account("technician", "TECHNICIAN", true, false);
        account("admin", "ADMIN", true, false);
    }

    // ---------- Login ----------

    @Test
    void rightPasswordLogsIn() throws Exception {
        mvc.perform(post("/api/v1/auth/login").param("username", "nurse").param("password", PASSWORD).with(csrf()))
                .andExpect(status().isOk());
        verify(users).recordSuccess("nurse");
        verify(auditLog).record("nurse", "LOGIN", null, null);
    }

    @Test
    void wrongPasswordIsRefusedAndCounted() throws Exception {
        mvc.perform(post("/api/v1/auth/login").param("username", "nurse").param("password", "wrong password").with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Invalid username or password."));
        verify(users).recordFailure("nurse");
        verify(users, never()).recordSuccess(anyString());
    }

    @Test
    void unknownUserGetsTheSameMessage() throws Exception {
        // The same answer as a wrong password, so nobody can find out which usernames exist.
        mvc.perform(post("/api/v1/auth/login").param("username", "nobody").param("password", PASSWORD).with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Invalid username or password."));
        verify(auditLog).record("unknown user", "LOGIN_FAILED", null, null);
    }

    @Test
    void fifthWrongPasswordLocksTheAccount() throws Exception {
        when(users.recordFailure("nurse")).thenReturn(5);

        mvc.perform(post("/api/v1/auth/login").param("username", "nurse").param("password", "wrong password").with(csrf()))
                .andExpect(status().isUnauthorized());

        verify(users).lock(eq("nurse"), any(Instant.class));
        verify(auditLog).record(eq("nurse"), eq("ACCOUNT_LOCKED"), isNull(), anyString());
    }

    @Test
    void lockedAccountCannotLogInEvenWithTheRightPassword() throws Exception {
        when(users.find("nurse")).thenReturn(Optional.of(new AppUserRepository.AppUser(
                "nurse", "nurse", "NURSE", encoder.encode(PASSWORD), true, 5,
                Instant.now().plusSeconds(600), false, null, null)));

        mvc.perform(post("/api/v1/auth/login").param("username", "nurse").param("password", PASSWORD).with(csrf()))
                .andExpect(status().isUnauthorized());
        verify(users, never()).recordSuccess(anyString());
    }

    @Test
    void disabledAccountCannotLogIn() throws Exception {
        account("nurse", "NURSE", false, false);

        mvc.perform(post("/api/v1/auth/login").param("username", "nurse").param("password", PASSWORD).with(csrf()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void loginWithoutCsrfTokenIsRefused() throws Exception {
        mvc.perform(post("/api/v1/auth/login").param("username", "nurse").param("password", PASSWORD))
                .andExpect(status().isForbidden());
    }

    // ---------- Roles ----------

    @Test
    void withoutLoginNothingCanBeSeen() throws Exception {
        mvc.perform(get("/api/v1/equipment")).andExpect(status().isUnauthorized());
    }

    @Test
    void everyRoleCanSeeTheMachines() throws Exception {
        for (String name : new String[]{"viewer", "nurse", "technician", "admin"}) {
            mvc.perform(get("/api/v1/equipment").with(user(name))).andExpect(status().isOk());
        }
    }

    @Test
    void onlyTheAdminCanOpenTheUsersPage() throws Exception {
        mvc.perform(get("/api/v1/admin/users").with(user("viewer"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/users").with(user("nurse"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/users").with(user("technician"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/users").with(user("admin"))).andExpect(status().isOk());
    }

    @Test
    void aViewerCannotAcknowledgeAnAlarmButANurseCan() throws Exception {
        mvc.perform(post("/api/v1/incidents/1/acknowledge").with(user("viewer")).with(csrf()))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/incidents/1/acknowledge").with(user("nurse")).with(csrf()))
                .andExpect(status().isOk());
    }

    @Test
    void onlyTechnicalStaffCanStartMaintenance() throws Exception {
        mvc.perform(post("/api/v1/equipment/BBR-001/maintenance").with(user("nurse")).with(csrf()))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/equipment/BBR-001/maintenance").with(user("technician")).with(csrf()))
                .andExpect(status().isOk());
    }

    @Test
    void roleIsReadFromTheDatabaseOnEveryRequest() throws Exception {
        // The session still says ADMIN, but an administrator changed the role to NURSE: refused at once.
        account("anna", "NURSE", true, false);
        mvc.perform(get("/api/v1/admin/users").with(user("anna").roles("ADMIN"))).andExpect(status().isForbidden());
    }

    @Test
    void aDisabledAccountIsLoggedOutAtOnce() throws Exception {
        account("nurse", "NURSE", false, false);
        mvc.perform(get("/api/v1/equipment").with(user("nurse"))).andExpect(status().isUnauthorized());
    }

    @Test
    void aTemporaryPasswordMustBeChangedFirst() throws Exception {
        account("nurse", "NURSE", true, true);
        mvc.perform(get("/api/v1/equipment").with(user("nurse"))).andExpect(status().isForbidden());
    }

    @Test
    void readingsNeedTheDeviceKeyNotALogin() throws Exception {
        mvc.perform(post("/api/v1/machines/BBR-001/measurements")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/machines/BBR-001/measurements").header("X-Api-Key", "wrong-key"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/machines/BBR-001/measurements").with(user("admin")).with(csrf()))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/machines/BBR-001/measurements").header("X-Api-Key", "test-key"))
                .andExpect(status().isOk());
    }

    private void account(String username, String role, boolean enabled, boolean mustChangePassword) {
        when(users.find(username)).thenReturn(Optional.of(new AppUserRepository.AppUser(
                username, username, role, encoder.encode(PASSWORD), enabled, 0, null, mustChangePassword, null, null)));
    }
}
