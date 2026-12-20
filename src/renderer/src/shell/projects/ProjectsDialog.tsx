import { useEffect, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { ConfirmDialog } from '../ConfirmDialog';
import styles from './ProjectsDialog.module.css';

type Raw = Record<string, unknown>;

const FIELDS = [
  { key: 'name', label: 'Name', placeholder: 'Anchorhold' },
  { key: 'jiraKey', label: 'Jira key', placeholder: 'ANCR' },
  { key: 'jiraBoardId', label: 'Jira board ID', placeholder: '42' },
  { key: 'plannerDir', label: 'Planner folder', placeholder: '/home/me/code/anchorhold' },
  { key: 'repo', label: 'GitHub repo', placeholder: 'owner/name' },
  { key: 'otherRepos', label: 'Other repos, comma separated (optional)', placeholder: 'owner/name, owner/name' },
] as const;

type Form = Record<(typeof FIELDS)[number]['key'], string>;

const EMPTY: Form = { name: '', jiraKey: '', jiraBoardId: '', plannerDir: '', repo: '', otherRepos: '' };

function projectsOf(raw: Raw): Raw[] {
  return Array.isArray(raw.projects)
    ? raw.projects.filter((p): p is Raw => typeof p === 'object' && p !== null && !Array.isArray(p))
    : [];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function title(project: Raw): string {
  return `${text(project.name)} (${text(project.jiraKey)})`;
}

function newProject(form: Form): Raw {
  return {
    name: form.name.trim(),
    jiraKey: form.jiraKey.trim(),
    jiraBoardId: Number(form.jiraBoardId),
    plannerDir: form.plannerDir.trim(),
    repo: form.repo.trim(),
    otherRepos: form.otherRepos
      .split(',')
      .map((r) => r.trim())
      .filter((r) => r !== ''),
  };
}

export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const [raw, setRaw] = useState<Raw | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [removing, setRemoving] = useState<Raw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void window.maple.config.raw().then((result) => {
      setRaw(result.raw);
      setError(result.error);
    });
  }, []);

  const save = async (current: Raw, projects: Raw[]): Promise<boolean> => {
    const next = { ...current, projects };
    setError(null);
    setSaving(true);
    try {
      const failed = await window.maple.config.save(next);
      if (failed !== null) {
        setError(failed);
        return false;
      }
      setRaw(next);
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const projects = raw === null ? [] : projectsOf(raw);

  return (
    <Dialog title="Projects" onClose={onClose}>
      <div className={styles.body}>
        {raw === null ? (
          error === null ? (
            <p>Loading projects…</p>
          ) : null
        ) : (
          <>
            <p className={styles.note}>
              Removing a project only takes it out of Maple. Its repo and Jira space stay as they are.
            </p>
            <ul className={styles.list}>
              {projects.map((project) => (
                <li key={text(project.jiraKey)} aria-label={title(project)} className={styles.row}>
                  <span>
                    {title(project)} <span className={styles.note}>{text(project.repo)}</span>
                  </span>
                  <span className={styles.remove}>
                    <Button
                      label="Remove"
                      disabled={projects.length < 2 || saving}
                      reason={projects.length < 2 ? 'Maple needs at least one project' : null}
                      onClick={() => {
                        setRemoving(project);
                      }}
                    />
                  </span>
                </li>
              ))}
            </ul>
            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                void save(raw, [...projects, newProject(form)]).then((saved) => {
                  if (saved) {
                    setForm(EMPTY);
                  }
                });
              }}
            >
              <h3>Add a project</h3>
              {FIELDS.map((field) => (
                <label key={field.key}>
                  <span>{field.label}</span>
                  <input
                    type={field.key === 'jiraBoardId' ? 'number' : 'text'}
                    required={field.key !== 'otherRepos'}
                    placeholder={field.placeholder}
                    value={form[field.key]}
                    onChange={(e) => {
                      setForm({ ...form, [field.key]: e.target.value });
                    }}
                  />
                </label>
              ))}
              <div className={styles.buttons}>
                <Button label="Add project" type="submit" variant="primary" busy={saving} busyLabel="Saving…" />
              </div>
            </form>
          </>
        )}
        {error !== null && <Notice tone="danger">{error}</Notice>}
      </div>
      {raw !== null && removing !== null && (
        <ConfirmDialog
          title={`Remove ${title(removing)}?`}
          body="Maple stops showing this project. Its repo, worktrees and Jira space are not touched."
          confirmLabel="Remove from Maple"
          danger
          busy={saving}
          busyLabel="Removing…"
          onCancel={() => {
            setRemoving(null);
          }}
          onConfirm={() => {
            void save(
              raw,
              projects.filter((p) => p !== removing),
            ).then(() => {
              setRemoving(null);
            });
          }}
        />
      )}
    </Dialog>
  );
}
