import { useEffect, useRef } from 'react'

type ConfirmDialogProps = {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
}

/** A yes/no question, e.g. "Log out?". */
export default function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onClose }: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog ref={dialogRef} className="ack-dialog confirm-dialog" aria-labelledby="confirm-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}>
      {open && (
        <>
          <header className="panel-header"><h2 id="confirm-title">{title}</h2></header>
          <div className="ack-body"><p className="ack-user">{message}</p></div>
          <footer className="ack-actions">
            <button type="button" className="button" onClick={onClose} autoFocus>Cancel</button>
            <button type="button" className="button button-primary" onClick={onConfirm}>{confirmLabel}</button>
          </footer>
        </>
      )}
    </dialog>
  )
}
