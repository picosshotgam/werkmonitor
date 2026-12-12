package com.werkmonitor.security;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class AppUserRepository {

    public record AppUser(
            String username,
            String displayName,
            String role,
            String passwordHash,
            boolean enabled,
            int failedAttempts,
            Instant lockedUntil,
            boolean mustChangePassword,
            Instant lastLoginAt,
            Instant activationExpiresAt
    ) {
        public boolean lockedAt(Instant now) {
            return lockedUntil != null && lockedUntil.isAfter(now);
        }
    }

    private final JdbcTemplate jdbcTemplate;

    public AppUserRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public Optional<AppUser> find(String username) {
        return jdbcTemplate.query(
                "SELECT " + COLUMNS + " FROM app_users WHERE username = ?",
                (resultSet, rowNumber) -> map(resultSet),
                username
        ).stream().findFirst();
    }

    public List<AppUser> findAll() {
        return jdbcTemplate.query("SELECT " + COLUMNS + " FROM app_users ORDER BY username",
                (resultSet, rowNumber) -> map(resultSet));
    }

    public Optional<AppUser> findByActivationCodeHash(String codeHash) {
        return jdbcTemplate.query(
                "SELECT " + COLUMNS + " FROM app_users WHERE activation_code_hash = ?",
                (resultSet, rowNumber) -> map(resultSet),
                codeHash
        ).stream().findFirst();
    }

    /**
     * Gives the account a new activation code and a password nobody knows, so the old password
     * stops working at once. Also clears a lockout.
     */
    public void startActivation(String username, String unknownPasswordHash, String codeHash, Instant expiresAt) {
        jdbcTemplate.update("""
                        UPDATE app_users SET password_hash = ?, must_change_password = TRUE,
                            activation_code_hash = ?, activation_expires_at = ?,
                            failed_attempts = 0, locked_until = NULL
                        WHERE username = ?
                        """, unknownPasswordHash, codeHash, Timestamp.from(expiresAt), username);
    }

    /** Sets the person's own password and uses up the code; false if the code is gone or expired. */
    public boolean activate(String codeHash, String passwordHash) {
        return jdbcTemplate.update("""
                        UPDATE app_users SET password_hash = ?, must_change_password = FALSE,
                            activation_code_hash = NULL, activation_expires_at = NULL,
                            failed_attempts = 0, locked_until = NULL
                        WHERE activation_code_hash = ? AND activation_expires_at > now() AND enabled
                        """, passwordHash, codeHash) == 1;
    }

    public long countEnabledAdmins() {
        Long count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM app_users WHERE role = 'ADMIN' AND enabled", Long.class);
        return count == null ? 0 : count;
    }

    /** Creates an account; returns false if the username is taken. */
    public boolean insert(String username, String displayName, String role, String passwordHash) {
        return jdbcTemplate.update("""
                        INSERT INTO app_users (username, display_name, role, password_hash, must_change_password)
                        VALUES (?, ?, ?, ?, TRUE) ON CONFLICT (username) DO NOTHING
                        """, username, displayName, role, passwordHash) == 1;
    }

    public void update(String username, String displayName, String role, boolean enabled) {
        jdbcTemplate.update("UPDATE app_users SET display_name = ?, role = ?, enabled = ? WHERE username = ?",
                displayName, role, enabled, username);
    }

    /** Sets a password. Temporary passwords (set by an administrator) must be changed at the next login. */
    public void setPassword(String username, String passwordHash, boolean temporary) {
        jdbcTemplate.update("""
                        UPDATE app_users SET password_hash = ?, must_change_password = ?,
                            activation_code_hash = NULL, activation_expires_at = NULL,
                            failed_attempts = 0, locked_until = NULL
                        WHERE username = ?
                        """, passwordHash, temporary, username);
    }

    private static final String COLUMNS = "username, display_name, role, password_hash, enabled, failed_attempts, "
            + "locked_until, must_change_password, last_login_at, activation_expires_at";

    private static AppUser map(java.sql.ResultSet resultSet) throws java.sql.SQLException {
        Timestamp lockedUntil = resultSet.getTimestamp("locked_until");
        Timestamp lastLogin = resultSet.getTimestamp("last_login_at");
        Timestamp activationExpires = resultSet.getTimestamp("activation_expires_at");
        return new AppUser(
                resultSet.getString("username"),
                resultSet.getString("display_name"),
                resultSet.getString("role"),
                resultSet.getString("password_hash"),
                resultSet.getBoolean("enabled"),
                resultSet.getInt("failed_attempts"),
                lockedUntil == null ? null : lockedUntil.toInstant(),
                resultSet.getBoolean("must_change_password"),
                lastLogin == null ? null : lastLogin.toInstant(),
                activationExpires == null ? null : activationExpires.toInstant()
        );
    }

    /** Counts a wrong password; returns the new count. */
    public int recordFailure(String username) {
        return jdbcTemplate.query(
                "UPDATE app_users SET failed_attempts = failed_attempts + 1 WHERE username = ? RETURNING failed_attempts",
                (resultSet, rowNumber) -> resultSet.getInt(1),
                username
        ).stream().findFirst().orElse(0);
    }

    public void lock(String username, Instant until) {
        jdbcTemplate.update(
                "UPDATE app_users SET failed_attempts = 0, locked_until = ? WHERE username = ?",
                Timestamp.from(until),
                username
        );
    }

    public void delete(String username) {
        jdbcTemplate.update("DELETE FROM app_users WHERE username = ?", username);
    }

    /** Clears a lockout (administrator unlock). */
    public void recordSuccessWithoutLogin(String username) {
        jdbcTemplate.update("UPDATE app_users SET failed_attempts = 0, locked_until = NULL WHERE username = ?", username);
    }

    public void recordSuccess(String username) {
        jdbcTemplate.update(
                "UPDATE app_users SET failed_attempts = 0, locked_until = NULL, last_login_at = now() WHERE username = ?",
                username
        );
    }
}
