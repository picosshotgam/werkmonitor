package com.werkmonitor.security;

/** The logged-in person, as the dashboard shows it. */
public record CurrentUserResponse(String username, String displayName, String role, boolean mustChangePassword) {

    static CurrentUserResponse of(AppUserRepository.AppUser user) {
        return new CurrentUserResponse(user.username(), user.displayName(), user.role(), user.mustChangePassword());
    }
}
