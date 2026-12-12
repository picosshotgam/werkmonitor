package com.werkmonitor.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Optional;

/**
 * Checks the logged-in person against the database on every request (OWASP: "permission should
 * be validated on every request"). So a change by an administrator works at once, not only at
 * the next login:
 * <ul>
 *   <li>a disabled account is logged out;</li>
 *   <li>a changed role applies to the next action;</li>
 *   <li>an account that must change its password gets only the PASSWORD_CHANGE role, which allows
 *       nothing but changing the password and logging out.</li>
 * </ul>
 */
public class CurrentUserFilter extends OncePerRequestFilter {

    private final AppUserRepository users;

    public CurrentUserFilter(AppUserRepository users) {
        this.users = users;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication instanceof UsernamePasswordAuthenticationToken && authentication.isAuthenticated()
                && authentication.getAuthorities().stream().noneMatch(a -> "ROLE_DEVICE".equals(a.getAuthority()))) {
            Optional<AppUserRepository.AppUser> user = users.find(authentication.getName());
            if (user.isEmpty() || !user.get().enabled()) {
                SecurityContextHolder.clearContext();
                HttpSession session = request.getSession(false);
                if (session != null) {
                    session.invalidate();
                }
            } else {
                String role = user.get().mustChangePassword() ? "PASSWORD_CHANGE" : user.get().role();
                var context = SecurityContextHolder.createEmptyContext();
                context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                        authentication.getPrincipal(), null, AuthorityUtils.createAuthorityList("ROLE_" + role)));
                SecurityContextHolder.setContext(context);
            }
        }
        chain.doFilter(request, response);
    }
}
