import { useState } from 'react'
import type { FormEvent } from 'react'

type LoginPageProps = {
  onLogin: (username: string, password: string) => Promise<void>
  /** E.g. "Your password is set" after an activation link. */
  notice?: string | null
}

/**
 * The first page: nothing of the dashboard is visible without a login. Every person logs in with
 * their own account; a failed login always shows the same message (OWASP).
 */
export default function LoginPage({ onLogin, notice }: LoginPageProps) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSending(true)
    setError(null)
    try {
      await onLogin(username.trim(), password)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Login failed.')
      setPassword('')
      setIsSending(false)
    }
  }

  return (
    <main className="login-page">
      <form className="login-card panel" onSubmit={submit} aria-labelledby="login-heading">
        <div className="login-brand">
          <span className="login-logo" aria-hidden="true">W</span>
          <div>
            <h1 id="login-heading">WerkMonitor</h1>
            <p>Equipment monitoring</p>
          </div>
        </div>
        {notice && <p className="form-success" role="status">{notice}</p>}
        <label className="form-field">
          <span>Username</span>
          <input type="text" value={username} autoComplete="username" required autoFocus
            onChange={(event) => setUsername(event.target.value)} />
        </label>
        <label className="form-field">
          <span>Password</span>
          <input type="password" value={password} autoComplete="current-password" required
            onChange={(event) => setPassword(event.target.value)} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="button button-primary login-submit" disabled={isSending}>
          {isSending ? 'Logging in…' : 'Log in'}
        </button>
        <p className="login-note">
          Use your own account; never share it. Forgot your password or account locked? Ask an administrator.
        </p>
      </form>
    </main>
  )
}
