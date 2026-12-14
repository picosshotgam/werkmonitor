package com.werkmonitor.security;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The password rules a new or reset password must pass (see PasswordPolicy and docs/security). */
class PasswordPolicyTest {

    @Test
    void acceptsAPasswordOfEightCharacters() {
        assertThatCode(() -> PasswordPolicy.check("anna", "Tz8!kq2m")).doesNotThrowAnyException();
    }

    @Test
    void acceptsALongPassphraseWithSpaces() {
        assertThatCode(() -> PasswordPolicy.check("anna", "blue river under the old bridge"))
                .doesNotThrowAnyException();
    }

    @Test
    void refusesSevenCharacters() {
        assertRefused("anna", "Tz8!kq2", "at least 8");
    }

    @Test
    void refusesAnEmptyOrMissingPassword() {
        assertRefused("anna", "", "at least 8");
        assertRefused("anna", null, "at least 8");
    }

    @Test
    void countsCharactersNotBytes() {
        // 8 characters, some of them outside the basic plane (emoji): still 8 characters.
        assertThatCode(() -> PasswordPolicy.check("anna", "ab😀cd😀ef")).doesNotThrowAnyException();
    }

    @Test
    void refusesMoreThan128Characters() {
        assertThatCode(() -> PasswordPolicy.check("anna", "x".repeat(128))).doesNotThrowAnyException();
        assertRefused("anna", "x".repeat(129), "at most 128");
    }

    @Test
    void refusesCommonPasswordsInAnyCase() {
        assertRefused("anna", "password", "too easy");
        assertRefused("anna", "PassWord", "too easy");
        assertRefused("anna", "12345678", "too easy");
        assertRefused("anna", "Krankenhaus", "too easy");
    }

    @Test
    void refusesAPasswordThatContainsTheUsername() {
        assertRefused("anna.schmidt", "my-Anna.Schmidt-2026", "too easy");
    }

    private static void assertRefused(String username, String password, String messagePart) {
        assertThatThrownBy(() -> PasswordPolicy.check(username, password))
                .isInstanceOfSatisfying(ResponseStatusException.class, error -> {
                    assertThat(error.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(error.getReason()).contains(messagePart);
                });
    }
}
