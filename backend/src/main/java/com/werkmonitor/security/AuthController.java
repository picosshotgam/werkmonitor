package com.werkmonitor.security;

import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.CurrentSecurityContext;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Login and logout themselves are handled by Spring Security (see SecurityConfig). */
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AppUserRepository users;

    public AuthController(AppUserRepository users) {
        this.users = users;
    }

    /**
     * Who is logged in; 204 when nobody is. Reading the CSRF token here makes sure the dashboard
     * always has a fresh XSRF-TOKEN cookie before it sends a login or an action.
     */
    @GetMapping("/me")
    public ResponseEntity<CurrentUserResponse> me(
            @CurrentSecurityContext(expression = "authentication") Authentication authentication,
            CsrfToken csrfToken
    ) {
        csrfToken.getToken();
        if (authentication == null || authentication instanceof AnonymousAuthenticationToken) {
            return ResponseEntity.noContent().build();
        }
        return users.find(authentication.getName())
                .filter(AppUserRepository.AppUser::enabled)
                .map(user -> ResponseEntity.ok(CurrentUserResponse.of(user)))
                .orElseGet(() -> ResponseEntity.noContent().build());
    }
}
