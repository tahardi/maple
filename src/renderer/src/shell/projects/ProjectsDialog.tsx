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
import { useMaple } from '../../store';
import { closeProjectTabs } from './closeProjectTabs';
import { projectError } from './projectError';
import { PROJECT_FIELDS } from './projectFields';
import { projectTabs } from './projectTabs';

type Raw = Record<string, unknown>;

const WAIT = 'Wait for the save to finish';

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function title(project: Raw): string {
  return `${text(project.name)} (${text(project.jiraKey)})`;
}

function removeBody(sessions: number): string {
  const body = 'Maple stops showing this project. Its repo, worktrees and Jira space are not touched.';
  if (sessions === 0) {
    return body;
  }
  const stops =
    sessions === 1
      ? 'Its open Claude session stops and its tab closes, even if it is still working.'
      : `Its ${String(sessions)} open Claude sessions stop and their tabs close, even ones still working.`;
  return `${body}\n\n${stops}`;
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
  const [discarding, setDiscarding] = useState(false);
  const tabs = useMaple((s) => s.tabs);

  useEffect(() => {
    void window.maple.config.raw().then((result) => {
      setRaw(result.raw);
      setInherited(result.inherited ?? {});
      setError(result.error);
    });
  }, []);

  const change = async (edit: (projects: Raw[]) => Raw[], after?: () => Promise<void>): Promise<boolean> => {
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
      await after?.();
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
    await change(
      (projects) => projects.filter((p) => p.jiraKey !== project.jiraKey),
      () => closeProjectTabs(project.jiraKey),
    );
    setRemoving(null);
  };

  const leave = () => {
    if (Object.keys(draft).length === 0) {
      onClose();
    } else {
      setDiscarding(true);
    }
  };

  const shown: Raw = { ...inherited, ...raw };
  const projects = records(shown.projects);
  const problem = draftProblem(draft);
  const folderHint = vmFolderHint(shown);
  const fields = PROJECT_FIELDS.map((field) => (field.key === 'plannerDir' ? { ...field, hint: folderHint } : field));
  const last = projects.length < 2 ? 'Maple needs at least one project' : null;
  const locked = saving ? WAIT : last;

  return (
    <Dialog title="Projects" onClose={leave} busy={saving} dismissable>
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
          <Button label="Close" onClick={leave} disabled={saving} reason={saving ? WAIT : null} />
        </div>
      </div>
      {removing !== null && (
        <ConfirmDialog
          title={`Remove ${title(removing)}?`}
          body={removeBody(projectTabs(tabs, removing.jiraKey).length)}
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
      {discarding && (
        <ConfirmDialog
          title="Discard this project?"
          body="The project you are adding is not saved yet."
          confirmLabel="Discard"
          danger
          onCancel={() => {
            setDiscarding(false);
          }}
          onConfirm={() => {
            setDiscarding(false);
            onClose();
          }}
        />
      )}
    </Dialog>
  );
}
