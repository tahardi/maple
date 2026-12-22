import styles from './PopOutButton.module.css';

export function PopOutButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      className={styles.popOut}
      data-variant="ghost"
      aria-label={`Open ${name} in notes window`}
      title="Open in notes window"
      draggable={false}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
      }}
    >
      ↗
    </button>
  );
}
