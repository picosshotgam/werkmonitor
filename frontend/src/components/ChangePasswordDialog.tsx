import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import NewPasswordFields from './NewPasswordFields'
import { newPasswordProblem, PASSWORD_TOO_SHORT } from '../utils/password'

type ChangePasswordDialogProps = {
  open: boolean
  /** First login with a temporary password: the dialog cannot be cancelled, only logged out. */
  required: boolean
  onChange: (currentPassword: string, newPassword: string) => Promise<void>
  onClose: () => void
  onLogout: () => void
}

/**
 * Change your own password. Rules: at least 8 characters, any characters allowed, no
 * "one capital and one digit" rules; a long sentence is a good password.
 */
export default function ChangePasswordDialog({ open, required, onChange, onClose, onLogout }: ChangePasswordDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  function reset() {
    setCurrent('')
    setNext('')
    setRepeat('')
    setError(null)
    setSubmitted(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSaving) return
    const problem = newPasswordProblem(next, repeat)
    setSubmitted(true)
    if (problem) {
      setError(problem === 'short' ? PASSWORD_TOO_SHORT : null)
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await onChange(current, next)
      reset()
      onClose()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'The password could not be changed.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <dialog ref={dialogRef} className="ack-dialog" aria-labelledby="password-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!required && !isSaving) { reset(); onClose() }
      }}>
      {open && (
        <form onSubmit={submit}>
          <header className="panel-header">
            <h2 id="password-title">{required ? 'Choose your own password' : 'Change password'}</h2>
          </header>
          <div className="ack-body">
            {required && (
              <p className="form-hint">
                Your administrator gave you a temporary password. Choose your own before you continue, so that only you know it.
              </p>
            )}
            <label className="form-field">
              <span>{required ? 'Temporary password' : 'Current password'}</span>
              <input type="password" value={current} autoComplete="current-password" required
                onChange={(event) => setCurrent(event.target.value)} />
            </label>
            <NewPasswordFields key={String(open)} next={next} repeat={repeat} onNextChange={setNext} onRepeatChange={setRepeat} submitted={submitted} />
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
          <footer className="ack-actions">
            {required
              ? <button type="button" className="button" onClick={() => { reset(); onLogout() }} disabled={isSaving}>Log out</button>
              : <button type="button" className="button" onClick={() => { reset(); onClose() }} disabled={isSaving}>Cancel</button>}
            <button type="submit" className="button button-primary" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Save password'}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  )
}
