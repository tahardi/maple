import { useEffect, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { Notice } from '../../blocks/Notice';
import type { XenaGuardrails } from '@shared/types/xena/xenaGuardrails';
import { APPLIES, VM_ROWS } from './vmRows';
import styles from '../SettingsDialog.module.css';

function valueAt(record: unknown, path: readonly string[]): string {
  const value = path.reduce<unknown>(
    (at, key) => (typeof at === 'object' && at !== null ? (at as Record<string, unknown>)[key] : undefined),
    record,
  );
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '—';
}

function Hosts({ title, hosts }: { title: string; hosts: readonly string[] }) {
  return (
    <div>
      <h4>{title}</h4>
      {hosts.length === 0 ? (
        <p className={styles.note}>None.</p>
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

export function XenaGuardrailsView() {
  const [g, setG] = useState<XenaGuardrails | null>(null);

  useEffect(() => {
    void window.maple.xena
      .guardrails()
      .catch((err: unknown) => ({
        vm: null,
        hosts: [],
        tokenHosts: [],
        alwaysHosts: [],
        errors: [`reading Xena's VM setup: ${errorText(err)}`],
      }))
      .then(setG);
  }, []);

  if (g === null) {
    return <p className={styles.note}>Reading Xena’s VM setup…</p>;
  }
  return (
    <>
      {g.errors.length > 0 && (
        <Notice tone="warning">
          <ul>
            {g.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Notice>
      )}
      {g.vm !== null && (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Setting</th>
              <th>Value</th>
              <th>When a change applies</th>
            </tr>
          </thead>
          <tbody>
            {VM_ROWS.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td>{valueAt(g.vm, row.path)}</td>
                <td>{APPLIES[row.applies]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Hosts title="Websites the VM can reach" hosts={g.hosts} />
      <Hosts title="Websites the token service can reach" hosts={g.tokenHosts} />
      <Hosts title="Websites you allowed with “always”" hosts={g.alwaysHosts} />
    </>
  );
}
