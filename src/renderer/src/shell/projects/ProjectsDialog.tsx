import { useEffect, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { PROJECT_KEY } from '@shared/jira/projectKey';
import { Badge } from '../blocks/Badge';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { ConfirmDialog } from '../ConfirmDialog';
import { RecordFields } from '../settings/fields/RecordFields';
import { records } from '../settings/sections/records';
import { vmFolderHint } from '../settings/sections/vmFolderHint';
import styles from '../settings/SettingsDialog.module.css';
import { projectError } from './projectError';
import { PROJECT_FIELDS } from './projectFields';

type Raw = Record<string, unknown>;

const WAIT = 'Wait for the save to finish';

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function title(project: Raw): string {
  return `${text(project.name)} (${text(project.jiraKey)})`;
}

function draftProblem(draft: Raw): string | null {
  if (PROJECT_FIELDS.some(({ key, required }) => required === true && draft[key] === undefined)) {
    return 'Fill in every field but Other repos';
  }
  return PROJECT_KEY.test(text(draft.jiraKey))
    ? null
    : 'The Jira key must be two or more capital letters and digits, like MPL';
}

export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const [raw, setRaw] = useState<Raw | null>(null);
  const [inherited, setInherited] = useState<Raw>({});
  const [draft, setDraft] = useState<Raw>({});
  const [formId, setFormId] = useState(0);
  const [removing, setRemoving] = useState<Raw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void window.maple.config.raw().then((result) => {
      setRaw(result.raw);
      setInherited(result.inherited ?? {});
      setError(result.error);
    });
  }, []);

  const change = async (edit: (projects: Raw[]) => Raw[]): Promise<boolean> => {
    setError(null);
    setSaving(true);
    try {
      const fresh = await window.maple.config.raw();
      if (fresh.raw === null) {
        setError(fresh.error);
        return false;
      }
      const current: Raw = { ...fresh.inherited, ...fresh.raw };
      const projects = edit(records(current.projects));
      const next = { ...fresh.raw, projects };
      const failed = await window.maple.config.save(next);
      if (failed !== null) {
        setError(projectError(failed, projects));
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

  const add = async () => {
    if (await change((projects) => [...projects, { otherRepos: [], ...draft }])) {
      setDraft({});
      setFormId(formId + 1);
    }
  };

  const remove = async (project: Raw) => {
    await change((projects) => projects.filter((p) => p.jiraKey !== project.jiraKey));
    setRemoving(null);
  };

  const shown: Raw = { ...inherited, ...raw };
  const projects = records(shown.projects);
  const problem = draftProblem(draft);
  const folderHint = vmFolderHint(shown);
  const fields = PROJECT_FIELDS.map((field) => (field.key === 'plannerDir' ? { ...field, hint: folderHint } : field));
  const last = projects.length < 2 ? 'Maple needs at least one project' : null;
  const locked = saving ? WAIT : last;

  return (
    <Dialog title="Projects" onClose={onClose} busy={saving} dismissable>
      <div className={styles.form}>
        {raw === null && error === null && <p>Loading projects…</p>}
        {raw !== null && (
          <div className={styles.layout}>
            <div className={styles.scroll}>
              <section className={styles.group}>
                <h3>Your projects</h3>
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
                            disabled={locked !== null}
                            reason={locked}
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
                  void add();
                }}
              >
                <h3>Add a project</h3>
                <p className={styles.note}>The repo and its Jira space must already exist.</p>
                <RecordFields key={formId} record={draft} fields={fields} onChange={setDraft} />
                <div className={styles.check}>
                  <Button
                    label="Add project"
                    type="submit"
                    variant="primary"
                    disabled={problem !== null}
                    reason={problem}
                    busy={saving}
                    busyLabel="Saving…"
                  />
                </div>
              </form>
            </div>
          </div>
        )}
        {error !== null && <Notice tone="danger">{error}</Notice>}
        <div className={styles.buttons}>
          <Button label="Close" onClick={onClose} disabled={saving} reason={saving ? WAIT : null} />
        </div>
      </div>
      {removing !== null && (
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
            void remove(removing);
          }}
        />
      )}
    </Dialog>
  );
}
