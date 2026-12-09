/** Same minimum as the backend (PasswordPolicy). */
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128

/** Counts characters like the backend does (an emoji is one character, not two). */
export function passwordLength(password: string) {
  return [...password].length
}

/** Why the new password cannot be saved yet: 'short', 'mismatch', or null when it is fine. */
export function newPasswordProblem(next: string, repeat: string) {
  if (passwordLength(next) < PASSWORD_MIN_LENGTH) return 'short'
  if (next !== repeat) return 'mismatch'
  return null
}

export const PASSWORD_TOO_SHORT = `The password must have at least ${PASSWORD_MIN_LENGTH} characters.`
