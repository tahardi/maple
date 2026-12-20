import { useEffect, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { Badge } from '../blocks/Badge';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { ConfirmDialog } from '../ConfirmDialog';
import { RecordFields } from '../settings/fields/RecordFields';
import styles from '../settings/SettingsDialog.module.css';
import { PROJECT_FIELDS, REQUIRED_FIELDS } from './projectFields';

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function title(project: Raw): string {
  return `${text(project.name)} (${text(project.jiraKey)})`;
}

export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const [raw, setRaw] = useState<Raw | null>(null);
  const [draft, setDraft] = useState<Raw>({});
  const [formId, setFormId] = useState(0);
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

  const projects = raw !== null && Array.isArray(raw.projects) ? raw.projects.filter(isRecord) : [];
  const missing = REQUIRED_FIELDS.some((key) => draft[key] === undefined);

  return (
    <Dialog title="Projects" onClose={onClose} dismissable>
      <div className={styles.form}>
        {raw === null ? (
          error === null && <p>Loading projects…</p>
        ) : (
          <div className={styles.scroll}>
            <section className={styles.group}>
              <h3>Your projects</h3>
              <p className={styles.note}>
                Removing a project only takes it out of Maple. Its repo, worktrees and Jira space stay as they are.
              </p>
              <ul className={styles.list}>
                {projects.map((project) => (
                  <li key={text(project.jiraKey)} aria-label={title(project)} className={styles.item}>
                    <div className={styles.itemHead}>
                      <span className={styles.check}>
                        <strong>{text(project.name)}</strong>
                        <Badge>{text(project.jiraKey)}</Badge>
                      </span>
                      <span className={styles.check}>
                        <Button
                          label="Remove…"
                          ariaLabel={`Remove ${title(project)}`}
                          disabled={projects.length < 2 || saving}
                          reason={projects.length < 2 ? 'Maple needs at least one project' : null}
                          onClick={() => {
                            setRemoving(project);
                          }}
                        />
                      </span>
                    </div>
                    <span className={styles.note}>
                      {text(project.repo)} · {text(project.plannerDir)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            <form
              className={styles.group}
              onSubmit={(e) => {
                e.preventDefault();
                void save(raw, [...projects, { otherRepos: [], ...draft }]).then((saved) => {
                  if (saved) {
                    setDraft({});
                    setFormId(formId + 1);
                  }
                });
              }}
            >
              <h3>Add a project</h3>
              <p className={styles.note}>The repo and its Jira space must already exist.</p>
              <RecordFields key={formId} record={draft} fields={PROJECT_FIELDS} onChange={setDraft} />
              <div className={styles.check}>
                <Button
                  label="Add project"
                  type="submit"
                  variant="primary"
                  disabled={missing}
                  reason={missing ? 'Fill in every field but Other repos' : null}
                  busy={saving}
                  busyLabel="Saving…"
                />
              </div>
            </form>
          </div>
        )}
        {error !== null && <Notice tone="danger">{error}</Notice>}
        <div className={styles.buttons}>
          <button type="button" onClick={onClose} data-autofocus>
            Close
          </button>
        </div>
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
