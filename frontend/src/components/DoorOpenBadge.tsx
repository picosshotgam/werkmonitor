import type { DoorState } from '../utils/door'
import { formatDuration, openSeconds } from '../utils/door'
import { DoorOpenIcon } from './Icons'

type DoorOpenBadgeProps = {
  state: DoorState | null
  now: number
  className?: string
}

/**
 * A live "Door open 0:12" badge that counts up every second; nothing when the door is closed.
 * Not a live region: a timer announced every second would drown out everything else.
 */
export default function DoorOpenBadge({ state, now, className }: DoorOpenBadgeProps) {
  if (!state?.open) return null
  const seconds = openSeconds(state, now)
  const tooLong = state.limitSeconds !== null && seconds > state.limitSeconds

  return (
    <span
      className={`door-badge${tooLong ? ' door-badge-too-long' : ''}${className ? ` ${className}` : ''}`}
      title={state.limitSeconds !== null ? `Alarm after ${formatDuration(state.limitSeconds)} open` : undefined}
    >
      <DoorOpenIcon className="icon door-badge-icon" />
      <span>{tooLong ? 'Door open too long' : 'Door open'}</span>
      <strong className="door-badge-timer">{formatDuration(seconds)}</strong>
    </span>
  )
}
