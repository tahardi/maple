import { useLayoutEffect, useRef, useState } from 'react';
import { useDismiss } from '@renderer/shell/menu/useDismiss';
import { useMenuKeys } from '@renderer/shell/menu/useMenuKeys';
import styles from './SessionMenu.module.css';

type Props = {
  x: number;
  y: number;
  unread: boolean;
  onToggleRead: () => void;
  onDismiss: () => void;
};

export function SessionMenu({ x, y, unread, onToggleRead, onDismiss }: Props) {
  const menu = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const box = menu.current?.getBoundingClientRect();
    if (box !== undefined) {
      setSize({ width: box.width, height: box.height });
    }
  }, []);

  useDismiss(menu, true, onDismiss);
  const onKeyDown = useMenuKeys(menu, true);

  const left = Math.max(0, Math.min(x, window.innerWidth - size.width));
  const top = Math.max(0, Math.min(y, window.innerHeight - size.height));

  return (
    <div ref={menu} role="menu" className={styles.menu} style={{ left, top }} onKeyDown={onKeyDown}>
      <button role="menuitem" onClick={onToggleRead}>
        {unread ? 'Mark as read' : 'Mark as unread'}
      </button>
    </div>
  );
}
