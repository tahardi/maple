import styles from './SettingsDialog.module.css';

export type NavGroup = { heading: string; titles: readonly string[] };

type SettingsNavProps = { groups: readonly NavGroup[]; active: string | null; onPick: (title: string) => void };

export function SettingsNav({ groups, active, onPick }: SettingsNavProps) {
  return (
    <nav aria-label="Settings sections" className={styles.nav}>
      {groups.map((group) => (
        <div key={group.heading}>
          <h4>{group.heading}</h4>
          <ul>
            {group.titles.map((title) => (
              <li key={title}>
                <button
                  type="button"
                  aria-current={title === active ? 'true' : undefined}
                  onClick={() => {
                    onPick(title);
                  }}
                >
                  {title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
