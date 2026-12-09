import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { actionError, postAction } from '../utils/api'
import NewPasswordFields from './NewPasswordFields'
import { newPasswordProblem, PASSWORD_TOO_SHORT } from '../utils/password'

type ActivationPageProps = {
  code: string
  onDone: (message: string | null) => void
}

/** Opened from an activation link: the person chooses their own password. */
export default function ActivationPage({ code, onDone }: ActivationPageProps) {
  const [account, setAccount] = useState<{ username: string; displayName: string } | null>(null)
  const [invalid, setInvalid] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [isSending, setIsSending] = useState(false)

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const response = await postAction('/api/v1/auth/activation/check', { code })
        if (!active) return
        if (response.ok) setAccount(await response.json() as { username: string; displayName: string })
        else setInvalid(await actionError(response, 'This activation link is not valid.'))
      } catch {
        if (active) setInvalid('The server cannot be reached. Try again in a moment.')
      }
    })()
    return () => { active = false }
  }, [code])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSending) return
    const problem = newPasswordProblem(password, repeat)
    setSubmitted(true)
    setError(problem === 'short' ? PASSWORD_TOO_SHORT : null)
    if (problem) return
    setIsSending(true)
    try {
      const response = await postAction('/api/v1/auth/activation', { code, newPassword: password })
      if (response.ok) {
        onDone('Your password is set. You can log in now.')
        return
      }
      setError(await actionError(response, 'The password could not be set.'))
    } catch {
      setError('The server cannot be reached. Try again in a moment.')
    }
    setIsSending(false)
  }

  return (
    <main className="login-page">
      <form className="login-card panel" onSubmit={submit} aria-labelledby="activation-heading">
        <div className="login-brand">
          <span className="login-logo" aria-hidden="true">W</span>
          <div>
            <h1 id="activation-heading">Choose your password</h1>
            <p>{account ? `${account.displayName} (${account.username})` : 'WerkMonitor'}</p>
          </div>
        </div>
        {invalid && (
          <>
            <p className="form-error" role="alert">{invalid}</p>
            <button type="button" className="button login-submit" onClick={() => onDone(null)}>Go to login</button>
          </>
        )}
        {!account && !invalid && <p className="form-hint" aria-busy="true">Checking the link…</p>}
        {account && (
          <>
            <input type="text" hidden readOnly value={account.username} autoComplete="username" />
            <NewPasswordFields next={password} repeat={repeat} onNextChange={setPassword} onRepeatChange={setRepeat} submitted={submitted} autoFocus />
            {error && <p className="form-error" role="alert">{error}</p>}
            <button type="submit" className="button button-primary login-submit" disabled={isSending}>
              {isSending ? 'Saving…' : 'Set password'}
            </button>
          </>
        )}
      </form>
    </main>
  )
}
