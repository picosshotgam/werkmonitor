import { useState } from 'react'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, passwordLength } from '../utils/password'


type NewPasswordFieldsProps = {
  next: string
  repeat: string
  onNextChange: (value: string) => void
  onRepeatChange: (value: string) => void
  autoFocus?: boolean
  /** True after a save attempt: then a mismatch is always shown. */
  submitted?: boolean
}

/**
 * "New password" and "New password again", with live feedback: how many characters are still
 * missing, and whether the two passwords match (shown as soon as they differ, or when the person
 * leaves the second field).
 */
export default function NewPasswordFields({ next, repeat, onNextChange, onRepeatChange, autoFocus, submitted }: NewPasswordFieldsProps) {
  const [repeatTouched, setRepeatTouched] = useState(false)
  const missing = PASSWORD_MIN_LENGTH - passwordLength(next)
  const mismatch = repeat !== next && (submitted || (repeat.length > 0 && (repeatTouched || !next.startsWith(repeat))))
  const matches = repeat.length > 0 && repeat === next

  return (
    <>
      <label className="form-field">
        <span>New password</span>
        <input type="password" value={next} autoComplete="new-password" required autoFocus={autoFocus}
          maxLength={PASSWORD_MAX_LENGTH} onChange={(event) => onNextChange(event.target.value)} />
        <span className="form-hint">
          {next.length > 0 && missing > 0
            ? `${missing} more character${missing === 1 ? '' : 's'} needed.`
            : `At least ${PASSWORD_MIN_LENGTH} characters. A few random words are easy to remember.`}
        </span>
      </label>
      <label className="form-field">
        <span>New password again</span>
        <input type="password" value={repeat} autoComplete="new-password" required maxLength={PASSWORD_MAX_LENGTH}
          aria-invalid={mismatch} onBlur={() => setRepeatTouched(true)}
          onChange={(event) => onRepeatChange(event.target.value)} />
        {mismatch && <span className="form-error" role="alert">The passwords do not match.</span>}
        {matches && <span className="form-success">The passwords match.</span>}
      </label>
    </>
  )
}
