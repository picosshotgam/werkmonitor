import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { SESSION_ENDED_EVENT, actionError, postAction, postForm } from '../utils/api'

export type Role = 'VIEWER' | 'NURSE' | 'TECHNICIAN' | 'ADMIN'
export type CurrentUser = { username: string; displayName: string; role: Role; mustChangePassword: boolean }

/** What each role may do; the backend checks the same rules (SecurityConfig). */
const PERMISSIONS = {
  acknowledge: ['NURSE', 'TECHNICIAN', 'ADMIN'],
  resetCounters: ['TECHNICIAN', 'ADMIN'],
  maintenance: ['TECHNICIAN', 'ADMIN'],
} satisfies Record<string, Role[]>
export type Permission = keyof typeof PERMISSIONS

export const ROLE_LABELS: Record<Role, string> = {
  VIEWER: 'Viewer (display)',
  NURSE: 'Nurse',
  TECHNICIAN: 'Technician',
  ADMIN: 'Administrator',
}

export function roleAllows(role: Role | undefined, permission: Permission) {
  return role !== undefined && (PERMISSIONS[permission] as Role[]).includes(role)
}

async function fetchCurrentUser(): Promise<CurrentUser | null> {
  const response = await fetch('/api/v1/auth/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
  if (response.status === 204 || !response.ok) return null
  return await response.json() as CurrentUser
}

/** The logged-in person. Everything needs a login; the role decides what may be changed. */
export function useAuth() {
  const [user, setUser] = useState<CurrentUser | null>(null)
  /** False until the first check of the session is done (avoids flashing the login page). */
  const [loaded, setLoaded] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setUser(await fetchCurrentUser())
    } catch {
      setUser(null)
    }
  }, [])

  useEffect(() => {
    // Loads the user and the CSRF cookie; .then keeps setState out of the effect body.
    fetchCurrentUser().then(setUser, () => setUser(null)).finally(() => setLoaded(true))
  }, [])

  useEffect(() => {
    const onSessionEnded = () => { void refresh() }
    window.addEventListener(SESSION_ENDED_EVENT, onSessionEnded)
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onSessionEnded)
  }, [refresh])

  const login = useCallback(async (username: string, password: string) => {
    const response = await postForm('/api/v1/auth/login', { username, password })
    if (!response.ok) throw new Error('Invalid username or password.')
    // The session and the CSRF token are new after login; load both.
    await refresh()
  }, [refresh])

  const logout = useCallback(async () => {
    await postForm('/api/v1/auth/logout', {})
    await refresh()
  }, [refresh])

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const response = await postAction('/api/v1/auth/password', { currentPassword, newPassword })
    if (!response.ok) throw new Error(await actionError(response, 'The password could not be changed.'))
    await refresh()
  }, [refresh])

  return { user, loaded, login, logout, refresh, changePassword }
}

export type Auth = ReturnType<typeof useAuth> & {
  /** Runs the action now if someone is logged in, otherwise after a successful login. */
  requireLogin: (action: () => void) => void
}

export const AuthContext = createContext<Auth | null>(null)

export function useAuthContext() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuthContext needs an AuthContext provider')
  return auth
}
