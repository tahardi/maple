import styles from '../SettingsDialog.module.css';

export function HostList({ title, hosts }: { title: string; hosts: readonly string[] }) {
  return (
    <div>
      <h4>{title}</h4>
      {hosts.length === 0 ? (
        <p className={styles.note}>None</p>
      ) : (
        <ul className={styles.hosts}>
          {hosts.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
