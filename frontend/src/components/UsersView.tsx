import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ROLE_LABELS, useAuthContext } from '../hooks/useAuth'
import type { Role } from '../hooks/useAuth'
import { useUsers } from '../hooks/useUsers'
import type { ActivationLink, ManagedUser } from '../hooks/useUsers'
import { formatTimestamp } from '../utils/formatters'
import ConfirmDialog from './ConfirmDialog'
import { PencilIcon, TrashIcon } from './Icons'

const ROLES: Role[] = ['VIEWER', 'NURSE', 'TECHNICIAN', 'ADMIN']

/** What each role may do; the backend enforces the same rules (SecurityConfig). */
const PERMISSIONS: { action: string; roles: Role[] }[] = [
  { action: 'See machines, readings and alarms', roles: ['VIEWER', 'NURSE', 'TECHNICIAN', 'ADMIN'] },
  { action: 'Acknowledge alarms', roles: ['NURSE', 'TECHNICIAN', 'ADMIN'] },
  { action: 'Reset counters', roles: ['TECHNICIAN', 'ADMIN'] },
  { action: 'Start / end maintenance mode', roles: ['TECHNICIAN', 'ADMIN'] },
  { action: 'Manage users and roles', roles: ['ADMIN'] },
]

/**
 * Administrator page: create accounts, give each person a role, disable accounts that are no
 * longer needed, reset passwords and unlock accounts. Every change is written to the audit log.
 */
export default function UsersView() {
  const { user: me } = useAuthContext()
  const { users, error, create, update, resetPassword, unlock, remove } = useUsers()
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [editing, setEditing] = useState<ManagedUser | null>(null)
  const [deleting, setDeleting] = useState<ManagedUser | null>(null)

  const [link, setLink] = useState<ActivationLink | null>(null)
  // Time the list was shown, to mark expired links (refreshes with each reload of the page).
  const [shownAt] = useState(() => Date.now())

  async function run(action: () => Promise<unknown>, success: string) {
    setMessage(null)
    try {
      await action()
      setMessage({ text: success, error: false })
    } catch (reason: unknown) {
      setMessage({ text: reason instanceof Error ? reason.message : 'The change failed.', error: true })
    }
  }

  const [resetting, setResetting] = useState<ManagedUser | null>(null)

  async function makeLink(action: () => Promise<ActivationLink>) {
    setMessage(null)
    try {
      setLink(await action())
    } catch (reason: unknown) {
      setMessage({ text: reason instanceof Error ? reason.message : 'The change failed.', error: true })
    }
  }
  const deletingUsed = deleting !== null && deleting.lastLoginAt !== null

  return (
    <div className="users-page">
      <section className="panel">
        <header className="panel-header"><h2>Accounts</h2></header>
        {error && <p className="form-error panel-message" role="alert">{error}</p>}
        {message && <p className={`${message.error ? 'form-error' : 'form-success'} panel-message`} role="status">{message.text}</p>}
        <div className="table-scroll">
          <table className="data-table users-table">
            <thead>
              <tr><th>User</th><th>Name</th><th>Role</th><th>Status</th><th>Last login</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <UserRow
                  key={user.username}
                  user={user}
                  isMe={user.username === me?.username}
                  onChange={(change, text) => run(() => update(user.username, change), text)}
                  onResetPassword={() => setResetting(user)}
                  onUnlock={() => run(() => unlock(user.username), `${user.username} unlocked.`)}
                  onEdit={() => setEditing(user)}
                  onDelete={() => setDeleting(user)}
                  now={shownAt}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <EditUserDialog
        user={editing}
        isMe={editing?.username === me?.username}
        onSave={(change) => {
          const username = editing?.username ?? ''
          setEditing(null)
          void run(() => update(username, change), `${username} saved.`)
        }}
        onClose={() => setEditing(null)}
      />

      <ConfirmDialog
        open={resetting !== null}
        title="Reset password"
        message={`Reset the password of ${resetting?.username ?? ''}? Their current password stops working now. You get a one-time link; with it they choose a new password themselves.`}
        confirmLabel="Reset password"
        onConfirm={() => {
          const username = resetting?.username ?? ''
          setResetting(null)
          void makeLink(() => resetPassword(username))
        }}
        onClose={() => setResetting(null)}
      />

      <ActivationLinkDialog link={link} onClose={() => setLink(null)} />

      {/* An account that was used appears in the audit trail: it is disabled instead of deleted. */}
      <ConfirmDialog
        open={deleting !== null}
        title={deletingUsed ? 'This account cannot be deleted' : 'Delete account'}
        message={!deleting ? '' : !deletingUsed
          ? `Delete the account ${deleting.username}? This cannot be undone.`
          : deleting.enabled
            ? `${deleting.username} has logged in before, so their name is in the audit trail. Disable the account instead? They can no longer log in, and the audit trail stays correct.`
            : `${deleting.username} has logged in before, so their name is in the audit trail. The account is already disabled and can no longer log in.`}
        confirmLabel={!deletingUsed ? 'Delete' : deleting?.enabled ? 'Disable account' : 'OK'}
        onConfirm={() => {
          const target = deleting
          setDeleting(null)
          if (!target) return
          if (!deletingUsed) void run(() => remove(target.username), `${target.username} deleted.`)
          else if (target.enabled) {
            void run(() => update(target.username, { displayName: target.displayName, role: target.role, enabled: false }),
              `${target.username} disabled.`)
          }
        }}
        onClose={() => setDeleting(null)}
      />

      <NewUserForm onCreate={(user) => void makeLink(() => create(user))} />

      <section className="panel">
        <header className="panel-header"><h2>What each role may do</h2></header>
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Action</th>{ROLES.map((role) => <th key={role}>{ROLE_LABELS[role]}</th>)}</tr></thead>
            <tbody>
              {PERMISSIONS.map((permission) => (
                <tr key={permission.action}>
                  <td>{permission.action}</td>
                  {ROLES.map((role) => <td key={role} className="perm-cell">{permission.roles.includes(role) ? '✔' : '—'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

type UserRowProps = {
  user: ManagedUser
  isMe: boolean
  onChange: (change: { displayName: string; role: Role; enabled: boolean }, text: string) => void
  onResetPassword: () => void
  onUnlock: () => void
  onEdit: () => void
  onDelete: () => void
  now: number
}

function UserRow({ user, isMe, onChange, onResetPassword, onUnlock, onEdit, onDelete, now }: UserRowProps) {
  const linkExpired = user.activationExpiresAt !== null && Date.parse(user.activationExpiresAt) <= now
  const status = !user.enabled ? 'Disabled'
    : user.locked ? 'Locked'
      : user.activationExpiresAt !== null ? (linkExpired ? 'Link expired' : 'Waiting for activation')
        : user.mustChangePassword ? 'Must set password' : 'Active'
  return (
    <tr className={user.enabled ? undefined : 'row-disabled'}>
      <td><strong>{user.username}</strong>{isMe && <span className="you-tag">you</span>}</td>
      <td>{user.displayName}</td>
      <td>
        <select
          value={user.role}
          disabled={isMe}
          title={isMe ? 'You cannot change your own role' : undefined}
          onChange={(event) => onChange(
            { displayName: user.displayName, role: event.target.value as Role, enabled: user.enabled },
            `${user.username} is now ${ROLE_LABELS[event.target.value as Role]}.`,
          )}
        >
          {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
        </select>
      </td>
      <td><span className={`user-status user-status-${status.split(' ')[0].toLowerCase()}`}>{status}</span></td>
      <td>{user.lastLoginAt ? formatTimestamp(user.lastLoginAt) : 'never'}</td>
      <td className="user-actions">
        <button type="button" className="button button-small button-icon" onClick={onEdit}
          title={`Edit ${user.username}`} aria-label={`Edit ${user.username}`}>
          <PencilIcon />
        </button>
        <button
          type="button"
          className="button button-small button-icon button-danger"
          disabled={isMe}
          onClick={onDelete}
          title={isMe ? 'You cannot delete your own account' : `Delete ${user.username}`}
          aria-label={`Delete ${user.username}`}
        >
          <TrashIcon />
        </button>
        <button type="button" className="button button-small" disabled={isMe}
          onClick={() => onChange(
            { displayName: user.displayName, role: user.role, enabled: !user.enabled },
            `${user.username} ${user.enabled ? 'disabled' : 'enabled'}.`,
          )}>
          {user.enabled ? 'Disable' : 'Enable'}
        </button>
        <button type="button" className="button button-small" onClick={onResetPassword} disabled={isMe}
          title={isMe ? 'Use Change password for your own account' : undefined}>Reset password</button>
        {user.locked && <button type="button" className="button button-small" onClick={onUnlock}>Unlock</button>}
      </td>
    </tr>
  )
}

function NewUserForm({ onCreate }: { onCreate: (user: { username: string; displayName: string; role: Role }) => void }) {
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState<Role>('NURSE')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onCreate({ username: username.trim().toLowerCase(), displayName: displayName.trim(), role })
    setUsername('')
    setDisplayName('')
    setRole('NURSE')
  }

  return (
    <section className="panel">
      <header className="panel-header"><h2>New account</h2></header>
      <form className="new-user-form" onSubmit={submit}>
        <label className="form-field"><span>Username</span>
          <input value={username} required maxLength={60} pattern="[a-zA-Z0-9._\-]+" autoComplete="off"
            placeholder="e.g. anna.schmidt" onChange={(event) => setUsername(event.target.value)} />
        </label>
        <label className="form-field"><span>Full name</span>
          <input value={displayName} required maxLength={120} autoComplete="off" onChange={(event) => setDisplayName(event.target.value)} />
        </label>
        <label className="form-field"><span>Role</span>
          <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
            {ROLES.map((value) => <option key={value} value={value}>{ROLE_LABELS[value]}</option>)}
          </select>
        </label>
        <div className="new-user-actions"><button type="submit" className="button button-primary">Create account</button></div>
      </form>
    </section>
  )
}

type EditUserDialogProps = {
  user: ManagedUser | null
  isMe: boolean
  onSave: (change: { displayName: string; role: Role; enabled: boolean }) => void
  onClose: () => void
}

/** Change an account's full name and role. */
function EditUserDialog({ user, isMe, onSave, onClose }: EditUserDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (user && !dialog.open) dialog.showModal()
    if (!user && dialog.open) dialog.close()
  }, [user])

  return (
    <dialog ref={dialogRef} className="ack-dialog" aria-labelledby="edit-user-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}>
      {user && <EditUserForm key={user.username} user={user} isMe={isMe} onSave={onSave} onClose={onClose} />}
    </dialog>
  )
}

function EditUserForm({ user, isMe, onSave, onClose }: { user: ManagedUser } & Omit<EditUserDialogProps, 'user'>) {
  const [displayName, setDisplayName] = useState(user.displayName)
  const [role, setRole] = useState<Role>(user.role)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSave({ displayName: displayName.trim(), role, enabled: user.enabled })
  }

  return (
    <form onSubmit={submit}>
      <header className="panel-header"><h2 id="edit-user-title">Edit {user.username}</h2></header>
      <div className="ack-body">
        <label className="form-field"><span>Full name</span>
          <input value={displayName} required maxLength={120} onChange={(event) => setDisplayName(event.target.value)} />
        </label>
        <label className="form-field"><span>Role</span>
          <select value={role} disabled={isMe} onChange={(event) => setRole(event.target.value as Role)}>
            {ROLES.map((value) => <option key={value} value={value}>{ROLE_LABELS[value]}</option>)}
          </select>
        </label>
      </div>
      <footer className="ack-actions">
        <button type="button" className="button" onClick={onClose}>Cancel</button>
        <button type="submit" className="button button-primary">Save</button>
      </footer>
    </form>
  )
}


/** Shows a new activation link once. The administrator gives it to the person in person. */
function ActivationLinkDialog({ link, onClose }: { link: ActivationLink | null; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (link && !dialog.open) { setCopied(false); dialog.showModal() }
    if (!link && dialog.open) dialog.close()
  }, [link])

  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.link)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <dialog ref={dialogRef} className="ack-dialog" aria-labelledby="activation-link-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}>
      {link && (
        <>
          <header className="panel-header"><h2 id="activation-link-title">Activation link · {link.username}</h2></header>
          <div className="ack-body">
            <p>Give this link to {link.username} in person. With it they choose their own password.</p>
            <input className="activation-link" readOnly value={link.link} onFocus={(event) => event.currentTarget.select()} />
            <p className="form-hint">
              Works once, until {formatTimestamp(link.expiresAt)}. It is shown only now; if it gets lost, use Reset password for a new one.
            </p>
          </div>
          <footer className="ack-actions">
            <button type="button" className="button" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</button>
            <button type="button" className="button button-primary" onClick={onClose}>Done</button>
          </footer>
        </>
      )}
    </dialog>
  )
}
