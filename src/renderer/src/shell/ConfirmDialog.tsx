import { Button } from './blocks/Button';
import { Dialog } from './blocks/Dialog';
import styles from './ConfirmDialog.module.css';

type ConfirmDialogProps = {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  busyLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  danger,
  busy,
  busyLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Dialog title={title} onClose={onCancel} busy={busy}>
      <p className={styles.body}>{body}</p>
      <div className={styles.buttons}>
        {busy === true ? (
          <Button label="Cancel" disabled reason="Wait for this to finish" />
        ) : (
          <button type="button" onClick={onCancel} data-autofocus>
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy === true}
          data-variant={danger === true ? 'danger' : 'primary'}
        >
          {busy === true ? (busyLabel ?? confirmLabel) : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
