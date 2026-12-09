import { useCallback, useEffect, useState } from 'react'
import type { Role } from './useAuth'
import { actionError, sendAction } from '../utils/api'

export type ManagedUser = {
  username: string
  displayName: string
  role: Role
  enabled: boolean
  locked: boolean
  mustChangePassword: boolean
  lastLoginAt: string | null
  /** Set while an activation link is waiting to be used. */
  activationExpiresAt: string | null
}

/** A new one-time link; the code is shown to the administrator only this once. */
export type ActivationLink = { username: string; link: string; expiresAt: string }

type ActivationResponse = { user: ManagedUser; activationCode: string; expiresAt: string }

/** The code goes after "#", so the browser never sends it to a server or into a log. */
function toLink(response: ActivationResponse): ActivationLink {
  return {
    username: response.user.username,
    link: `${window.location.origin}/#activate=${response.activationCode}`,
    expiresAt: response.expiresAt,
  }
}

async function send(url: string, method: 'POST' | 'PUT' | 'DELETE', body: unknown, fallback: string) {
  const response = await sendAction(method, url, body)
  if (!response.ok) throw new Error(await actionError(response, fallback))
  return response
}

/** Accounts for the administrator's Users page. */
export function useUsers() {
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/v1/admin/users', { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(await actionError(response, 'The users could not be loaded.'))
        return response.json() as Promise<ManagedUser[]>
      })
      .then((loaded) => { setUsers(loaded); setError(null) })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason.message : 'The users could not be loaded.')
      })
    return () => controller.abort()
  }, [version])

  const reload = () => setVersion((value) => value + 1)
  const path = (username: string) => `/api/v1/admin/users/${encodeURIComponent(username)}`

  const create = useCallback(async (user: { username: string; displayName: string; role: Role }) => {
    try {
      const response = await send('/api/v1/admin/users', 'POST', user, 'The account could not be created.')
      return toLink(await response.json() as ActivationResponse)
    } finally {
      reload()
    }
  }, [])
  const update = useCallback(async (username: string, change: { displayName: string; role: Role; enabled: boolean }) => {
    try {
      await send(path(username), 'PUT', change, 'The account could not be changed.')
    } finally {
      reload()
    }
  }, [])
  const resetPassword = useCallback(async (username: string) => {
    try {
      const response = await send(`${path(username)}/reset-password`, 'POST', undefined, 'The password could not be reset.')
      return toLink(await response.json() as ActivationResponse)
    } finally {
      reload()
    }
  }, [])
  const unlock = useCallback(async (username: string) => {
    await send(`${path(username)}/unlock`, 'POST', undefined, 'The account could not be unlocked.')
    reload()
  }, [])

  const remove = useCallback(async (username: string) => {
    await send(path(username), 'DELETE', undefined, 'The account could not be deleted.')
    reload()
  }, [])

  return { users, error, create, update, resetPassword, unlock, remove }
}
