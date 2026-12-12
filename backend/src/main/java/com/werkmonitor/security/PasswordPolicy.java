package com.werkmonitor.security;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;
import java.util.Set;

/**
 * Password rules from the OWASP Authentication Cheat Sheet:
 * <ul>
 *   <li>at least 8 characters (project decision). OWASP: 8 is the minimum when there is a second
 *       factor (MFA); without MFA it recommends 15. See docs/security/README.md, trade-offs.</li>
 *   <li>at most 128 (OWASP: allow at least 64, so passphrases fit);</li>
 *   <li>no composition rules (no "one capital, one digit"): every character is allowed;</li>
 *   <li>block common passwords: here only a small built-in list and the username itself. A real
 *       installation checks a breached-password list (e.g. Pwned Passwords).</li>
 * </ul>
 */
final class PasswordPolicy {

    static final int MIN_LENGTH = 8;
    static final int MAX_LENGTH = 128;
    private static final Set<String> COMMON = Set.of(
            "password", "passwort", "12345678", "123456789", "1234567890", "87654321", "11111111",
            "00000000", "qwertyui", "qwertzui", "asdfghjk", "iloveyou", "abcdefgh", "abcd1234",
            "password1", "passwort1", "willkommen", "welcome1", "letmein1", "hallo123", "admin123",
            "werkmonitor", "krankenhaus", "password1234567", "123456789012345", "passwordpassword",
            "qwertyuiopasdfg", "werkmonitor12345", "krankenhaus12345", "changemechangeme");

    private PasswordPolicy() {
    }

    static void check(String username, String password) {
        if (password == null || password.codePointCount(0, password.length()) < MIN_LENGTH) {
            throw invalid("The password must have at least " + MIN_LENGTH + " characters.");
        }
        if (password.length() > MAX_LENGTH) {
            throw invalid("The password can have at most " + MAX_LENGTH + " characters.");
        }
        String lower = password.toLowerCase(Locale.ROOT);
        if (COMMON.contains(lower) || lower.contains(username.toLowerCase(Locale.ROOT))) {
            throw invalid("This password is too easy to guess. Choose another one.");
        }
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
