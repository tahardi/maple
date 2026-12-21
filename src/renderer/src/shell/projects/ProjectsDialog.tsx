import { useEffect, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { Badge } from '../blocks/Badge';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { ConfirmDialog } from '../ConfirmDialog';
import { RecordFields } from '../settings/fields/RecordFields';
import { records } from '../settings/sections/records';
import { vmFolderHint } from '../settings/sections/vmFolderHint';
import styles from '../settings/SettingsDialog.module.css';
import { PROJECT_FIELDS } from './projectFields';

type Raw = Record<string, unknown>;

const WAIT = 'Wait for the save to finish';

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function title(project: Raw): string {
  return `${text(project.name)} (${text(project.jiraKey)})`;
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

  const add = async (current: Raw, projects: Raw[]) => {
    if (await save(current, [...projects, { otherRepos: [], ...draft }])) {
      setDraft({});
      setFormId(formId + 1);
    }
  };

  const remove = async (current: Raw, projects: Raw[]) => {
    await save(current, projects);
    setRemoving(null);
  };

  const shown: Raw = { ...inherited, ...raw };
  const projects = records(shown.projects);
  const missing = PROJECT_FIELDS.some(({ key, required }) => required === true && draft[key] === undefined);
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
                  void add(raw, projects);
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
                    disabled={missing}
                    reason={missing ? 'Fill in every field but Other repos' : null}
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
            void remove(
              raw,
              projects.filter((p) => p !== removing),
            );
          }}
        />
      )}
    </Dialog>
  );
}
