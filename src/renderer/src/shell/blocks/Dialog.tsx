import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react';
import styles from './Dialog.module.css';

type DialogProps = {
  title: string;
  onClose: () => void;
  busy?: boolean;
  dismissable?: boolean;
  children: ReactNode;
};

function onBackdrop(e: MouseEvent<HTMLDialogElement>): boolean {
  const box = e.currentTarget.getBoundingClientRect();
  const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
  return e.target === e.currentTarget && !inside;
}

export function Dialog({ title, onClose, busy = false, dismissable = false, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) {
      return;
    }
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={styles.dialog}
      closedby={busy ? 'none' : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy && e.target === e.currentTarget) {
          onClose();
        }
      }}
      onMouseDown={(e) => {
        pressedBackdrop.current = onBackdrop(e);
      }}
      onClick={(e) => {
        if (dismissable && !busy && pressedBackdrop.current && onBackdrop(e)) {
          onClose();
        }
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  );
}
