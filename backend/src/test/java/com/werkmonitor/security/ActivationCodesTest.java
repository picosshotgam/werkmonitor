package com.werkmonitor.security;

import org.junit.jupiter.api.Test;

import java.util.Base64;
import java.util.HashSet;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** One-time codes for activation links (OWASP Forgot Password Cheat Sheet). */
class ActivationCodesTest {

    @Test
    void codeHas256RandomBitsAndFitsInALink() {
        String code = ActivationCodes.newCode();

        // 32 bytes in base64url without padding = 43 characters, only link-safe characters.
        assertThat(code).hasSize(43).matches("[A-Za-z0-9_-]+");
        assertThat(Base64.getUrlDecoder().decode(code)).hasSize(32);
    }

    @Test
    void everyCodeIsDifferent() {
        Set<String> codes = new HashSet<>();
        for (int i = 0; i < 1000; i++) {
            codes.add(ActivationCodes.newCode());
        }
        assertThat(codes).hasSize(1000);
    }

    @Test
    void hashIsSha256InHexAndNotTheCodeItself() {
        String code = ActivationCodes.newCode();
        String hash = ActivationCodes.hash(code);

        assertThat(hash).hasSize(64).matches("[0-9a-f]+").isNotEqualTo(code);
    }

    @Test
    void sameCodeGivesSameHashSoTheLinkCanBeChecked() {
        String code = ActivationCodes.newCode();

        assertThat(ActivationCodes.hash(code)).isEqualTo(ActivationCodes.hash(code));
        assertThat(ActivationCodes.hash(code)).isNotEqualTo(ActivationCodes.hash(ActivationCodes.newCode()));
    }

    @Test
    void hashMatchesTheKnownSha256Value() {
        // SHA-256 of "abc" from the standard's test vectors (FIPS 180-2).
        assertThat(ActivationCodes.hash("abc"))
                .isEqualTo("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
}
