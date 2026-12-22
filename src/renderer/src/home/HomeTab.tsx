import type { Fetched } from '@shared/types/app/fetched';
import type { Card } from '@shared/types/jira/card';
import type { TabState } from '@shared/types/tabs/tabState';
import { useCallback, useRef, useState } from 'react';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { useMaple } from '../store';
import { Backlog } from '@renderer/home/backlog/Backlog';
import { Board } from './Board';
import { CardDetail } from './CardDetail';
import { Notice } from '@renderer/shell/blocks/Notice';
import styles from './HomeTab.module.css';
import { PlannerPane } from './PlannerPane';
import { readyToStart } from '@renderer/home/startQueue/readyToStart';
import { StartQueue } from '@renderer/home/startQueue/StartQueue';
import { useBacklog } from '@renderer/home/backlog/useBacklog';
import { useBacklogFilter } from '@renderer/home/backlog/useBacklogFilter';
import { AssigneeFilter } from '@renderer/home/assignee/AssigneeFilter';
import { useAssigneeFilter } from '@renderer/home/assignee/useAssigneeFilter';
import { useMe } from '@renderer/home/assignee/useMe';
import { DeleteCardsDialog } from '@renderer/home/direction/DeleteCardsDialog';
import { saveDirection } from '@renderer/home/direction/saveDirection';
import { useTriage } from '@renderer/home/direction/useTriage';
import type { NewCardDraft } from '@renderer/home/newCard/NewCardForm';
import { useHomeView, type HomeView } from './useHomeView';
import { useSprint } from './useSprint';
import { useStartQueue } from '@renderer/home/startQueue/useStartQueue';
import { errorText } from '@shared/errors/errorText';
import { othersCard } from '@shared/jira/othersCard';
import { SplitHandle } from '@renderer/shell/split/SplitHandle';
import { splitSize } from '@renderer/shell/split/splitSize';
import { useColumnDrag } from '@renderer/shell/split/useColumnDrag';

type Props = { projectKey: string };

const JIRA_LIMIT = 50;

const VIEWS: readonly { view: HomeView; label: string }[] = [
  { view: 'board', label: 'Board' },
  { view: 'backlog', label: 'Backlog' },
];

function staleMessage(fetchedAt: string | null): string {
  if (fetchedAt === null) {
    return 'Jira unreachable';
  }
  const at = new Date(fetchedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `Jira unreachable, last updated ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

function addBody(card: Card, sprintName: string): string {
  const blockers = card.blockedBy.filter((b) => b.status !== 'Done').map((b) => b.key);
  const blocked = blockers.length > 0 ? ` Blocked by ${blockers.join(', ')}.` : '';
  return `Move ${card.key} ${card.summary} into ${sprintName}?${blocked}`;
}

function planBlocked(...reads: readonly (Fetched<unknown> | null)[]): string | null {
  if (reads.includes(null)) {
    return 'Cards are loading';
  }
  return reads.some((read) => read?.data === null && read.error !== null) ? 'Jira is unreachable' : null;
}

async function inGroups(keys: readonly string[], send: (group: readonly string[]) => Promise<void>): Promise<void> {
  for (let i = 0; i < keys.length; i += JIRA_LIMIT) {
    await send(keys.slice(i, i + JIRA_LIMIT));
  }
}

function needsRefinement(card: Card): boolean {
  return card.labels.includes('needs-refinement');
}

function wasRefined(before: Card, now: Card): boolean {
  return !needsRefinement(now) && (needsRefinement(before) || before.descriptionMd !== now.descriptionMd);
}

export function HomeTab({ projectKey }: Props) {
  const { sprint, refresh: refreshSprint } = useSprint(projectKey);
  const { backlog, refresh: refreshBacklog } = useBacklog(projectKey);
  const assignee = useAssigneeFilter(projectKey, sprint?.data?.cards ?? []);
  const me = useMe();
  const tabs = useMaple((s) => s.tabs);
  const queue = useStartQueue();
  const activate = useMaple((s) => s.activate);
  const direction = useMaple((s) => s.config?.data?.projects.find((p) => p.jiraKey === projectKey)?.direction ?? '');
  const home = useRef<HTMLDivElement>(null);
  const { view, show } = useHomeView(projectKey);
  const planner = useColumnDrag(home, {
    storageKey: 'maple.split.homePlanner',
    initial: 40,
    min: 20,
    max: 70,
    toSize: (rect, p) =>
      splitSize(rect, { x: p.clientX, y: p.clientY }, { axis: 'x', edge: 'end', unit: '%', min: 20, max: 70 }),
  });
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [backlogPicked, setBacklogPicked] = useState<readonly string[]>([]);
  const [suggested, setSuggested] = useState<readonly string[]>([]);
  const [confirming, setConfirming] = useState<'accept' | 'acceptAndStart' | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const [batch, setBatch] = useState<'start' | 'accept' | 'acceptAndStart' | 'add' | 'addRefined' | null>(null);
  const [dropping, setDropping] = useState<readonly Card[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [closingTests, setClosingTests] = useState<readonly Card[] | null>(null);
  const [movingTests, setMovingTests] = useState(false);
  const [refining, setRefining] = useState<readonly Card[]>([]);
  const backlogCards = backlog?.data?.flatMap((g) => g.cards) ?? [];
  const openCards = [...(sprint?.data?.cards ?? []), ...backlogCards].filter((c) => c.status !== 'Done');
  const testCards = openCards.filter((c) => c.labels.includes('test-card'));
  const toRefine = openCards.filter(needsRefinement);
  const refinedReady = backlogCards
    .filter((c) => refining.some((before) => before.key === c.key && wasRefined(before, c)))
    .map((c) => c.key);
  const triage = useTriage(
    projectKey,
    openCards.map((c) => c.key),
  );
  const backlogFilter = useBacklogFilter(projectKey, [...(sprint?.data?.cards ?? []), ...backlogCards]);
  const adding = backlogCards
    .filter((c) => view === 'backlog' && backlogFilter.isShown(c) && backlogPicked.includes(c.key))
    .map((c) => c.key);
  const backlogToDo = backlogCards.filter((c) => c.status === 'To Do');
  const accepting = backlogToDo.filter((c) => suggested.includes(c.key));
  const toAccept = accepting.map((c) => c.key);
  const toDo = assignee.shown.filter((c) => c.status === 'To Do');
  const queuedKeys = queue.cards.map((c) => c.cardKey);
  const titles = new Map([...(sprint?.data?.cards ?? []), ...backlogCards].map((c) => [c.key, c.summary]));
  const selected = toDo
    .filter((c) => !othersCard(c, me))
    .map((c) => c.key)
    .filter((key) => picked.includes(key) && !queuedKeys.includes(key));
  const openKeys = new Set([
    ...tabs.filter((t) => t.projectKey === projectKey).flatMap((t) => t.cardKey ?? []),
    ...queuedKeys,
  ]);
  const ready = readyToStart(toDo, openKeys, me);
  const sprintCard = sprint?.data?.cards.find((c) => c.key === detailKey) ?? null;
  const backlogCard = sprintCard ? null : (backlogCards.find((c) => c.key === detailKey) ?? null);
  const card = sprintCard ?? backlogCard;
  const confirmCard = backlogCards.find((c) => c.key === confirmKey) ?? null;
  const activeSprint = sprint?.data ?? null;
  const tabFor = (key: string) =>
    tabs.find((t) => t.kind === 'card' && t.projectKey === projectKey && t.cardKey === key) ?? null;
  const activateTab = (tab: TabState) => {
    activate(tab.id);
  };
  const select = (key: string) => {
    setDetailKey(key);
  };
  const closeDetail = () => {
    if (confirmKey === null && confirming === null) {
      setDetailKey(null);
    }
  };
  const markBusy = (keys: readonly string[], busy: boolean) => {
    setBusyKeys((now) => {
      const next = new Set(now);
      for (const key of keys) {
        if (busy) {
          next.add(key);
        } else {
          next.delete(key);
        }
      }
      return next;
    });
  };
  const run = (key: string, action: Promise<TabState | null>) => {
    markBusy([key], true);
    action
      .then((tab) => {
        setFailure(null);
        if (tab) {
          activateTab(tab);
        }
      })
      .catch((err: unknown) => {
        setFailure(errorText(err));
      })
      .finally(() => {
        markBusy([key], false);
      });
  };
  const toggle = (key: string) => {
    setPicked(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  };
  const toggleBacklog = (key: string) => {
    setBacklogPicked(adding.includes(key) ? adding.filter((k) => k !== key) : [...adding, key]);
  };
  const start = async (keys: readonly string[]): Promise<readonly string[]> => {
    setFailure(null);
    markBusy(keys, true);
    const started: TabState[] = [];
    try {
      for (const [i, key] of keys.entries()) {
        try {
          const tab = await window.maple.tabs.startCard(projectKey, key);
          if (tab) {
            started.push(tab);
          }
        } catch (err: unknown) {
          setFailure(`starting ${key}: ${errorText(err)}`);
          return keys.slice(i);
        }
      }
    } finally {
      markBusy(keys, false);
    }
    if (started[0]) {
      activateTab(started[0]);
    }
    return [];
  };
  const startSelected = async (keys: readonly string[]) => {
    setPicked(await start(keys));
  };

  const onBatch = useCallback((keys: string[]) => {
    setPicked(keys);
    setSuggested(keys);
  }, []);
  const accept = async (andStart: boolean) => {
    setConfirming(null);
    setFailure(null);
    const sprintId = sprint?.data?.id;
    if (sprintId === undefined) {
      setFailure('moving cards to sprint: no active sprint');
      return;
    }
    const startKeys = [...selected, ...toAccept];
    try {
      await window.maple.jira.moveToSprint(sprintId, toAccept);
    } catch (err: unknown) {
      setFailure(errorText(err));
      return;
    } finally {
      refreshSprint();
      refreshBacklog();
    }
    if (andStart) {
      await startSelected(startKeys);
    }
  };
  const addToSprint = async (key: string, sprintId: number) => {
    setConfirmKey(null);
    setFailure(null);
    try {
      await window.maple.jira.moveToSprint(sprintId, [key]);
    } catch (err: unknown) {
      setFailure(errorText(err));
    } finally {
      refreshSprint();
      refreshBacklog();
    }
  };
  const addSelected = async (sprintId: number) => {
    setFailure(null);
    setBatch('add');
    try {
      await window.maple.jira.moveToSprint(sprintId, adding);
      setBacklogPicked([]);
    } catch (err: unknown) {
      setFailure(errorText(err));
    } finally {
      setBatch(null);
      refreshSprint();
      refreshBacklog();
    }
  };
  const plan = (next: string) => {
    setFailure(null);
    const id = triage.reset();
    if (next !== direction) {
      saveDirection(projectKey, next).catch((err: unknown) => {
        setFailure(errorText(err));
      });
    }
    return id;
  };
  const deleteCards = async (keys: readonly string[]) => {
    setFailure(null);
    setDeleting(true);
    try {
      await inGroups(keys, (group) => window.maple.jira.deleteCards(group));
    } catch (err: unknown) {
      setFailure(errorText(err));
    } finally {
      setDeleting(false);
      setDropping(null);
      refreshSprint();
      refreshBacklog();
    }
  };
  const newCard = async (draft: NewCardDraft): Promise<string | null> => {
    setFailure(null);
    let filed: string | null = null;
    try {
      const { key } = await window.maple.jira.newCard(projectKey, draft);
      filed = key;
      if (activeSprint) {
        await window.maple.jira.moveToSprint(activeSprint.id, [key]);
      }
    } catch (err: unknown) {
      setFailure(filed === null ? errorText(err) : `adding new card ${filed}: ${errorText(err)}`);
    } finally {
      refreshSprint();
      refreshBacklog();
    }
    return filed;
  };
  const closeTests = async (keys: readonly string[]) => {
    setFailure(null);
    setMovingTests(true);
    try {
      await inGroups(keys, (group) => window.maple.jira.closeCards(group));
    } catch (err: unknown) {
      setFailure(errorText(err));
    } finally {
      setMovingTests(false);
      setClosingTests(null);
      refreshSprint();
      refreshBacklog();
    }
  };
  const addRefined = async (sprintId: number) => {
    setFailure(null);
    setBatch('addRefined');
    try {
      await inGroups(refinedReady, (group) => window.maple.jira.moveToSprint(sprintId, group));
      setRefining((now) => now.filter((c) => !refinedReady.includes(c.key)));
    } catch (err: unknown) {
      setFailure(errorText(err));
    } finally {
      setBatch(null);
      refreshSprint();
      refreshBacklog();
    }
  };
  const onAddToSprint = activeSprint
    ? () => {
        setConfirmKey(detailKey);
      }
    : null;

  return (
    <div ref={home} className={styles.home} data-testid="home">
      <div className={styles.main} data-testid="board-area" onPointerDown={closeDetail}>
        <div role="group" aria-label="View" className={styles.views}>
          {VIEWS.map((v) => (
            <button
              key={v.view}
              aria-pressed={view === v.view}
              onClick={() => {
                show(v.view);
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
        {sprint === null && (
          <p role="status" className={styles.empty}>
            Loading sprint…
          </p>
        )}
        {sprint && sprint.error !== null && <Notice tone="warning">{staleMessage(sprint.fetchedAt)}</Notice>}
        {view === 'backlog' && backlog === null && (
          <p role="status" className={styles.empty}>
            Loading backlog…
          </p>
        )}
        {view === 'backlog' && backlog && backlog.error !== null && <Notice tone="danger">{backlog.error}</Notice>}
        {view === 'backlog' && backlog?.data && (
          <Backlog
            sprint={activeSprint}
            groups={backlog.data}
            filter={backlogFilter}
            highlighted={toAccept}
            queued={queuedKeys}
            picked={adding}
            onSelect={select}
            onToggle={activeSprint ? toggleBacklog : undefined}
          />
        )}
        {view === 'board' && activeSprint && (
          <Board
            projectKey={projectKey}
            sprint={{ ...activeSprint, cards: [...assignee.shown] }}
            me={me}
            selected={new Set(selected)}
            onSelect={select}
            onToggle={toggle}
            openKeys={openKeys}
            starting={busyKeys}
            onStart={(key) => {
              void start([key]);
            }}
            queued={queuedKeys}
            status={<StartQueue queue={queue} titles={titles} />}
            filter={<AssigneeFilter pick={assignee.pick} options={assignee.options} onPick={assignee.setPick} />}
          />
        )}
        {view === 'board' && sprint?.data === null && sprint.error === null && (
          <p className={styles.empty}>No active sprint</p>
        )}
        {card && (
          <CardDetail
            card={card}
            tab={tabFor(card.key)}
            me={me}
            busy={busyKeys.has(card.key)}
            onStart={() => {
              void start([card.key]);
            }}
            onOpen={() => {
              run(card.key, window.maple.tabs.openCard(projectKey, card.key));
            }}
            onReview={() => {
              run(card.key, window.maple.tabs.reviewCard(projectKey, card.key));
            }}
            onGoTo={() => {
              const tab = tabFor(card.key);
              if (tab) {
                activateTab(tab);
              }
            }}
            onClose={closeDetail}
            onAddToSprint={backlogCard ? onAddToSprint : undefined}
            queuePlace={queuedKeys.includes(card.key) ? queuedKeys.indexOf(card.key) + 1 : undefined}
          />
        )}
      </div>
      <SplitHandle drag={planner} axis="x" label="Resize planner" />
      <PlannerPane
        projectKey={projectKey}
        width={planner.size}
        cards={openCards}
        direction={direction}
        planBlocked={planBlocked(sprint, backlog)}
        onPlan={plan}
        rework={triage.rework}
        drop={triage.drop}
        onDelete={() => {
          setDropping(openCards.filter((c) => triage.drop.includes(c.key)));
        }}
        onNewCard={newCard}
        onRefine={() => {
          const asked = triage.rework.length > 0 ? openCards.filter((c) => triage.rework.includes(c.key)) : toRefine;
          setRefining((now) => [...now.filter((c) => !asked.some((a) => a.key === c.key)), ...asked]);
        }}
        refinedCount={activeSprint ? refinedReady.length : 0}
        onAddRefined={() => {
          if (activeSprint) {
            void addRefined(activeSprint.id);
          }
        }}
        testCount={testCards.length}
        onCloseTests={() => {
          setClosingTests(testCards);
        }}
        onBatch={onBatch}
        selected={selected}
        readyCount={ready.length}
        refineCount={toRefine.length}
        onSelectReady={() => {
          setPicked(ready.every((key) => selected.includes(key)) ? [] : [...new Set([...selected, ...ready])]);
        }}
        onStart={() => {
          setBatch('start');
          void startSelected(selected).finally(() => {
            setBatch(null);
          });
        }}
        onClear={() => {
          setPicked([]);
          setBacklogPicked([]);
          setFailure(null);
        }}
        adding={adding}
        onAdd={() => {
          if (activeSprint) {
            void addSelected(activeSprint.id);
          }
        }}
        toAccept={toAccept}
        onAccept={() => {
          setConfirming('accept');
        }}
        onAcceptAndStart={() => {
          setConfirming('acceptAndStart');
        }}
        failure={failure ?? queue.failure}
        busy={batch}
      />
      {confirming && (
        <ConfirmDialog
          title={confirming === 'accept' ? 'Add cards to the sprint?' : 'Add cards to the sprint and start them?'}
          body={`Add to ${sprint?.data?.name ?? 'the sprint'}: ${accepting.map((c) => `${c.key} ${c.summary}`).join('; ')}`}
          confirmLabel={confirming === 'accept' ? 'Add to sprint' : 'Add and start'}
          onConfirm={() => {
            setBatch(confirming);
            void accept(confirming === 'acceptAndStart').finally(() => {
              setBatch(null);
            });
          }}
          onCancel={() => {
            setConfirming(null);
          }}
        />
      )}
      {dropping && (
        <DeleteCardsDialog
          cards={dropping}
          me={me}
          busy={deleting}
          onConfirm={(keys) => {
            void deleteCards(keys);
          }}
          onCancel={() => {
            setDropping(null);
          }}
        />
      )}
      {closingTests && (
        <ConfirmDialog
          title="Move test cards to Done?"
          body={closingTests.map((c) => `${c.key} ${c.summary}`).join('; ')}
          confirmLabel={`Move ${String(closingTests.length)} to Done`}
          busy={movingTests}
          busyLabel="Moving…"
          onConfirm={() => {
            void closeTests(closingTests.map((c) => c.key));
          }}
          onCancel={() => {
            setClosingTests(null);
          }}
        />
      )}
      {confirmCard && activeSprint && (
        <ConfirmDialog
          title="Add to sprint?"
          body={addBody(confirmCard, activeSprint.name)}
          confirmLabel="Add to sprint"
          onConfirm={() => {
            const key = confirmCard.key;
            markBusy([key], true);
            void addToSprint(key, activeSprint.id).finally(() => {
              markBusy([key], false);
            });
          }}
          onCancel={() => {
            setConfirmKey(null);
          }}
        />
      )}
    </div>
  );
}
