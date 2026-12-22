import type { TabState } from '@shared/types/tabs/tabState';
import { refinePrompt } from '@shared/prompts/refinePrompt';
import { DIRECTION_LIMIT } from '@shared/prompts/directionLimit';
import { NEW_CARD_LIMITS } from '@shared/jira/newCardLimits';
import { directionPrompt } from '@shared/prompts/directionPrompt';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { fakeMaple } from '../testing/fakeMaple';
import { PlannerPane } from './PlannerPane';

type Into = ((text: string) => void) | null;

const pane = vi.hoisted((): { dictateInto: Into } => ({ dictateInto: null }));

vi.mock('../claude/ClaudePane', () => ({
  ClaudePane: ({ tabId, bar, dictateInto }: { tabId: string; bar?: ReactNode; dictateInto: Into }) => {
    pane.dictateInto = dictateInto;
    return (
      <div>
        {bar}
        <div data-testid="claude-pane">{tabId}</div>
      </div>
    );
  },
}));

const PLANNER: TabState = {
  id: 'p1',
  projectKey: 'DIG',
  kind: 'planner',
  cardKey: null,
  sessionId: 's-p1',
  worktreePath: null,
  worktreePaths: [],
};

const PLAN_ID = 'ab12cd34';

type Options = {
  selected?: readonly string[];
  adding?: readonly string[];
  toAccept?: readonly string[];
  readyCount?: number;
  refineCount?: number;
  direction?: string;
  planBlocked?: string | null;
  rework?: readonly string[];
  drop?: readonly string[];
  refinedCount?: number;
  testCount?: number;
  newCard?: () => Promise<string | null>;
  failure?: string | null;
  busy?: 'start' | 'accept' | 'acceptAndStart' | 'add' | 'addRefined' | null;
};

function setup(
  {
    selected = [],
    adding = [],
    toAccept = [],
    readyCount = 0,
    refineCount = 0,
    direction = 'Vault search next',
    planBlocked = null,
    rework = [],
    drop = [],
    refinedCount = 0,
    testCount = 0,
    newCard = () => Promise.resolve('DIG-77'),
    failure = null,
    busy = null,
  }: Options = {},
  planner: Promise<TabState> = Promise.resolve(PLANNER),
) {
  let emit: (keys: string[]) => void = () => undefined;
  const unsubscribe = vi.fn();
  const onBatchEvent = vi.fn((_projectKey: string, cb: (keys: string[]) => void) => {
    emit = cb;
    return unsubscribe;
  });
  const openPlanner = vi.fn(() => planner);
  const sendPrompt = vi.fn();
  fakeMaple({ tabs: { openPlanner }, session: { onBatch: onBatchEvent, sendPrompt } });
  const onBatch = vi.fn();
  const onSelectReady = vi.fn();
  const onStart = vi.fn();
  const onClear = vi.fn();
  const onAccept = vi.fn();
  const onAcceptAndStart = vi.fn();
  const onAdd = vi.fn();
  const onPlan = vi.fn(() => PLAN_ID);
  const onDelete = vi.fn();
  const onNewCard = vi.fn(newCard);
  const onRefine = vi.fn();
  const onAddRefined = vi.fn();
  const onCloseTests = vi.fn();
  const plannerPane = (saved: string) => (
    <PlannerPane
      projectKey="DIG"
      cards={[]}
      direction={saved}
      planBlocked={planBlocked}
      onPlan={onPlan}
      rework={rework}
      drop={drop}
      onDelete={onDelete}
      onNewCard={onNewCard}
      onRefine={onRefine}
      refinedCount={refinedCount}
      onAddRefined={onAddRefined}
      testCount={testCount}
      onCloseTests={onCloseTests}
      onBatch={onBatch}
      selected={selected}
      readyCount={readyCount}
      refineCount={refineCount}
      onSelectReady={onSelectReady}
      onStart={onStart}
      onClear={onClear}
      adding={adding}
      onAdd={onAdd}
      toAccept={toAccept}
      onAccept={onAccept}
      onAcceptAndStart={onAcceptAndStart}
      failure={failure}
      busy={busy}
      width={40}
    />
  );
  const { unmount, rerender } = render(plannerPane(direction));
  return {
    unmount,
    saveDirection: (saved: string) => {
      rerender(plannerPane(saved));
    },
    unsubscribe,
    openPlanner,
    sendPrompt,
    onBatch,
    onSelectReady,
    onStart,
    onClear,
    onAccept,
    onAcceptAndStart,
    onAdd,
    onPlan,
    onDelete,
    onNewCard,
    onRefine,
    onAddRefined,
    onCloseTests,
    onBatchEvent,
    emit: (keys: string[]) => {
      act(() => {
        emit(keys);
      });
    },
  };
}

async function openNewCard(summary: string, note = '') {
  await screen.findByTestId('claude-pane');
  await userEvent.click(screen.getByRole('button', { name: 'New card' }));
  if (summary !== '') {
    await userEvent.keyboard(summary);
  }
  if (note !== '') {
    await userEvent.type(screen.getByRole('textbox', { name: 'Card note' }), note);
  }
}

function speak(text: string) {
  act(() => {
    pane.dictateInto?.(text);
  });
}

async function sendPlan(text: string) {
  await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
  await userEvent.clear(screen.getByRole('textbox', { name: 'Direction' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Direction' }), text);
  await userEvent.click(screen.getByRole('button', { name: 'Send plan' }));
}

describe('PlannerPane', () => {
  test('opens the project planner and shows its session', async () => {
    // given
    const { openPlanner } = setup();
    // when
    const pane = await screen.findByTestId('claude-pane');
    // then
    expect(openPlanner).toHaveBeenCalledWith('DIG');
    expect(pane).toHaveTextContent('p1');
  });

  test('Plan opens a focused direction box and Send plan sends it, reports it, and clears the batch', async () => {
    // given
    const { sendPrompt, onBatch, onPlan } = setup({ selected: ['DIG-44'] });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    // then
    const box = screen.getByRole('textbox', { name: 'Direction' });
    expect(box).toHaveFocus();
    expect(box).toHaveValue('Vault search next');
    // when
    await userEvent.clear(box);
    await userEvent.type(box, 'Vault first');
    await userEvent.click(screen.getByRole('button', { name: 'Send plan' }));
    // then
    expect(sendPrompt).toHaveBeenCalledWith('p1', directionPrompt('DIG', 'Vault first', [], PLAN_ID));
    expect(onPlan).toHaveBeenCalledWith('Vault first');
    expect(onBatch).toHaveBeenCalledWith([]);
    expect(screen.queryByRole('textbox', { name: 'Direction' })).not.toBeInTheDocument();
  });

  test('an empty direction box cannot be sent and says why', async () => {
    // given
    setup({ direction: '' });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    // then
    expect(screen.getByRole('button', { name: 'Plan' })).toBeDisabled();
    expect(screen.getByText('Write or dictate where the project is heading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send plan' })).not.toBeInTheDocument();
  });

  test.each([
    { name: 'Cancel', close: () => userEvent.click(screen.getByRole('button', { name: 'Cancel' })) },
    { name: 'Escape', close: () => userEvent.keyboard('{Escape}') },
  ])('$name closes the direction box and keeps the text', async ({ close }) => {
    // given
    const { sendPrompt } = setup({ direction: '' });
    await screen.findByTestId('claude-pane');
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Direction' }), 'Half a thought');
    // when
    await close();
    // then
    expect(screen.queryByRole('textbox', { name: 'Direction' })).not.toBeInTheDocument();
    expect(sendPrompt).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(screen.getByRole('textbox', { name: 'Direction' })).toHaveValue('Half a thought');
  });

  test('Plan is off with the reason while the cards cannot be trusted', async () => {
    // given
    setup({ planBlocked: 'Cards are loading' });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.getByRole('button', { name: 'Plan' })).toBeDisabled();
    expect(screen.getByText('Cards are loading')).toBeInTheDocument();
  });

  test('the direction box takes at most as much text as the config keeps', async () => {
    // given
    setup();
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    // then
    expect(screen.getByRole('textbox', { name: 'Direction' })).toHaveAttribute('maxlength', String(DIRECTION_LIMIT));
  });

  test('Plan opens with a direction saved elsewhere, even after an earlier plan', async () => {
    // given
    const { saveDirection } = setup();
    await screen.findByTestId('claude-pane');
    await sendPlan('Vault first');
    // when
    saveDirection('From the config file');
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    // then
    expect(screen.getByRole('textbox', { name: 'Direction' })).toHaveValue('From the config file');
  });

  test('a direction changed back after a plan does not bring the sent text back', async () => {
    // given
    const { saveDirection, sendPrompt } = setup({ rework: ['DIG-3'] });
    await screen.findByTestId('claude-pane');
    await sendPlan('Vault first');
    saveDirection('Vault first');
    // when
    saveDirection('Vault search next');
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    // then
    expect(screen.getByRole('textbox', { name: 'Direction' })).toHaveValue('Vault search next');
    expect(sendPrompt).toHaveBeenLastCalledWith('p1', refinePrompt('DIG', ['DIG-3'], 'Vault search next'));
  });

  test('a sent direction that was not saved stays in the box', async () => {
    // given
    setup();
    await screen.findByTestId('claude-pane');
    await sendPlan('Vault first');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    // then
    expect(screen.getByRole('textbox', { name: 'Direction' })).toHaveValue('Vault first');
  });

  test('a batch event reaches onBatch', async () => {
    // given
    const { onBatch, onBatchEvent, emit } = setup();
    await screen.findByTestId('claude-pane');
    // when
    emit(['DIG-44', 'DIG-99']);
    // then
    expect(onBatchEvent).toHaveBeenCalledWith('DIG', expect.any(Function));
    expect(onBatch).toHaveBeenCalledWith(['DIG-44', 'DIG-99']);
  });

  test.each([
    { name: 'a batch', keys: ['DIG-44', 'DIG-99'] },
    { name: 'an empty batch', keys: [] },
  ])('a redrawn planner repeating $name leaves the selection alone', async ({ keys }) => {
    // given
    const { onBatch, emit } = setup();
    await screen.findByTestId('claude-pane');
    emit(keys);
    onBatch.mockClear();
    // when
    emit([...keys]);
    // then
    expect(onBatch).not.toHaveBeenCalled();
  });

  test('a redrawn planner repeating several earlier batches leaves the selection alone', async () => {
    // given
    const { onBatch, emit } = setup();
    await screen.findByTestId('claude-pane');
    emit(['DIG-44']);
    emit(['DIG-99']);
    onBatch.mockClear();
    // when
    emit(['DIG-44']);
    emit(['DIG-99']);
    // then
    expect(onBatch).not.toHaveBeenCalled();
  });

  test('a new batch after a repeat reaches onBatch', async () => {
    // given
    const { onBatch, emit } = setup();
    await screen.findByTestId('claude-pane');
    emit(['DIG-44']);
    emit(['DIG-44']);
    onBatch.mockClear();
    // when
    emit(['DIG-99']);
    // then
    expect(onBatch).toHaveBeenCalledWith(['DIG-99']);
  });

  test('the same batch after Send plan reaches onBatch', async () => {
    // given
    const { onBatch, emit } = setup();
    await screen.findByTestId('claude-pane');
    emit(['DIG-44']);
    await sendPlan('Vault first');
    onBatch.mockClear();
    // when
    emit(['DIG-44']);
    // then
    expect(onBatch).toHaveBeenCalledWith(['DIG-44']);
  });

  test('Refine sends the refine command to the planner', async () => {
    // given
    const { sendPrompt, onBatch } = setup({ refineCount: 2 });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    // then
    expect(sendPrompt).toHaveBeenCalledWith('p1', refinePrompt('DIG', [], 'Vault search next'));
    expect(onBatch).not.toHaveBeenCalled();
  });

  test('Refine with nothing to refine is disabled and says why', async () => {
    // given
    setup({ refineCount: 0 });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.getByRole('button', { name: 'Refine' })).toBeDisabled();
    expect(screen.getByText('Nothing to refine')).toBeInTheDocument();
  });

  test('Refine with rework cards refines just those cards with the direction', async () => {
    // given
    const { sendPrompt } = setup({ rework: ['DIG-3', 'DIG-5'] });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    // then
    expect(sendPrompt).toHaveBeenCalledWith('p1', refinePrompt('DIG', ['DIG-3', 'DIG-5'], 'Vault search next'));
  });

  test('Refine uses the direction just sent, not text left unsent', async () => {
    // given
    const { sendPrompt } = setup({ rework: ['DIG-3'] });
    await screen.findByTestId('claude-pane');
    await sendPlan('Vault first');
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Direction' }), ' or maybe not');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    // then
    expect(sendPrompt).toHaveBeenLastCalledWith('p1', refinePrompt('DIG', ['DIG-3'], 'Vault first'));
  });

  test('New card creates the card, then refines it with the direction', async () => {
    // given
    const { onNewCard, sendPrompt } = setup();
    await openNewCard('Search the vault', 'From Home');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Create card' }));
    // then
    expect(onNewCard).toHaveBeenCalledWith({ summary: 'Search the vault', note: 'From Home' });
    expect(sendPrompt).toHaveBeenCalledWith('p1', refinePrompt('DIG', ['DIG-77'], 'Vault search next'));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await openNewCard('');
    expect(screen.getByRole('textbox', { name: 'Card summary' })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Card summary' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Card note' })).toHaveValue('');
  });

  test('New card refines with the direction last sent, not text left unsent', async () => {
    // given
    const { sendPrompt } = setup();
    await screen.findByTestId('claude-pane');
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Direction' }), ' or maybe not');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openNewCard('Search the vault');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Create card' }));
    // then
    expect(sendPrompt).toHaveBeenCalledWith('p1', refinePrompt('DIG', ['DIG-77'], 'Vault search next'));
  });

  test('a card that fails to create keeps the form open and refines nothing', async () => {
    // given
    const { sendPrompt } = setup({ newCard: () => Promise.resolve(null) });
    await openNewCard('Search the vault', 'From Home');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Create card' }));
    // then
    expect(screen.getByRole('textbox', { name: 'Card summary' })).toHaveValue('Search the vault');
    expect(screen.getByRole('textbox', { name: 'Card note' })).toHaveValue('From Home');
    expect(screen.getByRole('button', { name: 'Create card' })).toBeEnabled();
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('while the card is created the form cannot change or close', async () => {
    // given
    setup({ newCard: () => new Promise(() => undefined) });
    await openNewCard('Search the vault');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Create card' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Card summary' }), ' twice{Escape}');
    // then
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Card summary' })).toHaveValue('Search the vault');
  });

  test.each([
    { name: 'without a summary', summary: '', planBlocked: null, want: 'Give the card a summary' },
    {
      name: 'while the sprint is unknown',
      summary: 'Vault',
      planBlocked: 'Cards are loading',
      want: 'Cards are loading',
    },
  ])('Create card is off $name and says why', async ({ summary, planBlocked, want }) => {
    // given
    setup({ planBlocked });
    // when
    await openNewCard(summary);
    // then
    const create = screen.getByRole('button', { name: 'Create card' });
    expect(create).toBeDisabled();
    expect(create).toHaveAccessibleDescription(want);
  });

  test.each([
    { name: 'Cancel', close: () => userEvent.click(screen.getByRole('button', { name: 'Cancel' })) },
    { name: 'Escape', close: () => userEvent.keyboard('{Escape}') },
  ])('$name closes the new card form and keeps the text', async ({ close }) => {
    // given
    const { onNewCard } = setup();
    await openNewCard('Search the vault');
    // when
    await close();
    // then
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(onNewCard).not.toHaveBeenCalled();
    await openNewCard('');
    expect(screen.getByRole('textbox', { name: 'Card summary' })).toHaveValue('Search the vault');
  });

  test('Refine reports that a refine started', async () => {
    // given
    const { onRefine } = setup({ refineCount: 1 });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    // then
    expect(onRefine).toHaveBeenCalledTimes(1);
  });

  test.each([
    { name: 'Add 2 refined to sprint', handler: 'onAddRefined' as const },
    { name: 'Move 3 test cards to Done…', handler: 'onCloseTests' as const },
  ])('$name calls its handler', async ({ name, handler }) => {
    // given
    const handlers = setup({ refinedCount: 2, testCount: 3 });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name }));
    // then
    expect(handlers[handler]).toHaveBeenCalledTimes(1);
  });

  test('Add refined to sprint reads Adding… while it runs', async () => {
    // given
    setup({ refinedCount: 2, busy: 'addRefined' });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled();
  });

  test('Add refined to sprint says to wait while another action runs', async () => {
    // given
    setup({ refinedCount: 2, busy: 'add', adding: ['DIG-50'] });
    // when
    await screen.findByTestId('claude-pane');
    // then
    const add = screen.getByRole('button', { name: 'Add 2 refined to sprint' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription('Wait for the current action');
  });

  test('with nothing refined and no test cards neither button shows', async () => {
    // given
    setup();
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.queryByRole('button', { name: /refined to sprint|to Done/ })).not.toBeInTheDocument();
  });

  test('dictation fills the open direction box', async () => {
    // given
    setup();
    await screen.findByTestId('claude-pane');
    expect(pane.dictateInto).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    // when
    speak('and search');
    // then
    expect(screen.getByRole('textbox', { name: 'Direction' })).toHaveValue('Vault search next and search');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(pane.dictateInto).toBeNull();
  });

  test('dictation fills the note of a new card', async () => {
    // given
    setup();
    await openNewCard('Search the vault');
    // when
    speak('from Home');
    speak('with filters');
    // then
    expect(screen.getByRole('textbox', { name: 'Card note' })).toHaveValue('from Home with filters');
    expect(screen.getByRole('textbox', { name: 'Card summary' })).toHaveValue('Search the vault');
  });

  test.each([
    { box: 'Direction', button: 'Plan', limit: DIRECTION_LIMIT },
    { box: 'Card note', button: 'New card', limit: NEW_CARD_LIMITS.note },
  ])('words dictated into $box are cut to its limit', async ({ box, button, limit }) => {
    // given
    setup();
    await screen.findByTestId('claude-pane');
    await userEvent.click(screen.getByRole('button', { name: button }));
    // when
    speak('x'.repeat(limit + 1));
    // then
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: box }).value).toHaveLength(limit);
  });

  test('dropped cards show a delete button that asks first', async () => {
    // given
    const { onDelete, sendPrompt } = setup({ drop: ['DIG-7'] });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Delete 1 dropped…' }));
    // then
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('Refine is disabled until the planner opens', async () => {
    // given
    let open: (tab: TabState) => void = () => undefined;
    const { sendPrompt } = setup(
      { refineCount: 1 },
      new Promise<TabState>((resolve) => {
        open = resolve;
      }),
    );
    const button = screen.getByRole('button', { name: 'Refine' });
    // when
    await userEvent.click(button);
    // then
    expect(button).toBeDisabled();
    expect(sendPrompt).not.toHaveBeenCalled();
    await act(async () => {
      open(PLANNER);
      await Promise.resolve();
    });
    expect(screen.getByRole('button', { name: 'Refine' })).toBeEnabled();
  });

  test('Select ready (2) calls onSelectReady', async () => {
    // given
    const { onSelectReady } = setup({ readyCount: 2 });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Select ready (2)' }));
    // then
    expect(onSelectReady).toHaveBeenCalledTimes(1);
  });

  test('Select ready (0) is disabled', async () => {
    // given
    setup({ readyCount: 0 });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.getByRole('button', { name: 'Select ready (0)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Select ready (0)' })).toHaveAccessibleDescription('No cards are ready');
  });

  test('while an action runs, Select ready and Clear say to wait', async () => {
    // given
    setup({ selected: ['DIG-41'], readyCount: 1, busy: 'start' });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.getByRole('button', { name: 'Select ready (1)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled();
    expect(screen.getAllByText('Wait for the current action')).toHaveLength(2);
  });

  test('a selection shows Start N selected and Clear', async () => {
    // given
    const { onStart, onClear } = setup({ selected: ['DIG-41', 'DIG-42'] });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start 2 selected' }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    // then
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  test('Add 2 to sprint sits after Start and calls onAdd', async () => {
    // given
    const { onAdd } = setup({ selected: ['DIG-41'], adding: ['DIG-50', 'DIG-51'] });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add 2 to sprint' }));
    // then
    const batch = within(screen.getByRole('group', { name: 'Batch' }))
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(batch).toEqual(['Select ready (0)', 'Start 1 selected', 'Add 2 to sprint', 'Clear']);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  test('while the planner suggests cards, the one add button adds only its suggestions', async () => {
    // given
    const { onAdd, onAccept } = setup({ adding: ['DIG-50', 'DIG-51'], toAccept: ['DIG-60'] });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add 1 to sprint…' }));
    // then
    expect(screen.queryByRole('button', { name: 'Add 2 to sprint' })).not.toBeInTheDocument();
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onAdd).not.toHaveBeenCalled();
  });

  test('Add to sprint reads Adding… while it runs', async () => {
    // given
    setup({ adding: ['DIG-50'], busy: 'add' });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.queryByRole('button', { name: 'Add 1 to sprint' })).not.toBeInTheDocument();
    const add = screen.getByRole('button', { name: 'Adding…' });
    expect(add).toBeDisabled();
    expect(add).toHaveAttribute('aria-busy', 'true');
  });

  test('Clear shows when only backlog cards are ticked', async () => {
    // given
    const { onClear } = setup({ adding: ['DIG-50'] });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    // then
    expect(screen.queryByRole('button', { name: /^Start/ })).not.toBeInTheDocument();
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  test.each([
    { busy: 'add' as const, disabled: ['Start 1 selected', 'Clear'] },
    { busy: 'start' as const, disabled: ['Add 1 to sprint', 'Clear'] },
  ])('while $busy runs, $disabled are disabled', async ({ busy, disabled }) => {
    // given
    setup({ selected: ['DIG-41'], adding: ['DIG-50'], busy });
    // when
    await screen.findByTestId('claude-pane');
    // then
    for (const name of disabled) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
      expect(screen.getByRole('button', { name })).toHaveAccessibleDescription('Wait for the current action');
    }
  });

  test('no selection shows neither Start nor Clear', async () => {
    // given
    setup();
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.queryByRole('button', { name: /^Start/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
  });

  test('the bar shows its buttons in order', async () => {
    // given
    setup({ selected: ['DIG-41'], toAccept: ['DIG-50'], readyCount: 1, refineCount: 1 });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Plan',
      'New card',
      'Refine',
      'Select ready (1)',
      'Start 1 selected',
      'Clear',
      'Add 1 to sprint…',
      'Add 1 and start…',
    ]);
  });

  test('groups the planning and batch buttons', async () => {
    // given
    setup({ selected: ['DIG-41'], toAccept: ['DIG-50'], readyCount: 1, refineCount: 1 });
    // when
    await screen.findByTestId('claude-pane');
    // then
    const buttonsIn = (name: string) =>
      within(screen.getByRole('group', { name }))
        .getAllByRole('button')
        .map((b) => b.textContent);
    expect(buttonsIn('Plan')).toEqual(['Plan', 'New card', 'Refine']);
    expect(buttonsIn('Batch')).toEqual([
      'Select ready (1)',
      'Start 1 selected',
      'Clear',
      'Add 1 to sprint…',
      'Add 1 and start…',
    ]);
  });

  test('Start and Accept and start all are primary', async () => {
    // given
    setup({ selected: ['DIG-41'], toAccept: ['DIG-50'], readyCount: 1, refineCount: 1 });
    // when
    await screen.findByTestId('claude-pane');
    // then
    const primary = screen.getAllByRole('button').filter((b) => b.dataset.variant === 'primary');
    expect(primary.map((b) => b.textContent)).toEqual(['Start 1 selected', 'Add 1 and start…']);
    const others = screen.getAllByRole('button').filter((b) => !primary.includes(b));
    others.forEach((b) => {
      expect(b).not.toHaveAttribute('data-variant');
    });
  });

  test('shows no start queue', async () => {
    // given
    setup();
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.queryByRole('list', { name: 'Start queue' })).not.toBeInTheDocument();
    expect(screen.queryByText(/queued/)).not.toBeInTheDocument();
  });

  test('shows the failure outside the button groups', async () => {
    // given
    setup({ failure: 'starting DIG-41: boom' });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.getByRole('alert').closest('[role="group"]')).toBeNull();
  });

  test('shows Nothing to start outside the button groups', async () => {
    // given
    const { emit } = setup();
    await screen.findByTestId('claude-pane');
    // when
    emit([]);
    // then
    const nothing = screen.getByText('Nothing to start right now');
    expect(nothing.closest('[role="group"]')).toBeNull();
  });

  test('shows Nothing to start and a failure on the same status line', async () => {
    // given
    const { emit } = setup({ failure: 'starting DIG-41: boom' });
    await screen.findByTestId('claude-pane');
    // when
    emit([]);
    // then
    expect(screen.getByRole('alert').parentElement).toContainElement(screen.getByText('Nothing to start right now'));
  });

  test('renders no status line when there is nothing to report', async () => {
    // given
    setup();
    // when
    const pane = await screen.findByTestId('claude-pane');
    // then
    expect(screen.getByRole('group', { name: 'Batch' }).nextElementSibling).toBe(pane);
  });

  test('Accept N and Accept N and start all show the count and call their handlers', async () => {
    // given
    const { onAccept, onAcceptAndStart } = setup({ toAccept: ['DIG-50', 'DIG-51'] });
    await screen.findByTestId('claude-pane');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add 2 to sprint…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add 2 and start…' }));
    // then
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onAcceptAndStart).toHaveBeenCalledTimes(1);
  });

  test('no backlog cards to accept shows no Accept buttons', async () => {
    // given
    setup({ selected: ['DIG-41'] });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.queryByRole('button', { name: /^Add \d+ (to sprint|and start)…$/ })).not.toBeInTheDocument();
  });

  test('backlog cards to accept hide Nothing to start', async () => {
    // given
    const { emit } = setup({ toAccept: ['DIG-50'] });
    await screen.findByTestId('claude-pane');
    // when
    emit(['DIG-50']);
    // then
    expect(screen.queryByText('Nothing to start right now')).not.toBeInTheDocument();
  });

  test('a failure shows in an alert', async () => {
    // given
    setup({ selected: ['DIG-42'], failure: 'starting DIG-41: boom' });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.getByRole('alert')).toHaveTextContent(/^starting DIG-41: boom$/);
  });

  test('an empty batch shows Nothing to start and no Start button', async () => {
    // given
    const { emit } = setup();
    await screen.findByTestId('claude-pane');
    // when
    emit([]);
    // then
    await waitFor(() => {
      expect(screen.getByText('Nothing to start right now')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /^Start/ })).not.toBeInTheDocument();
  });

  test('no batch answer yet shows neither Start nor Nothing to start', async () => {
    // given
    setup();
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.queryByText('Nothing to start right now')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Start/ })).not.toBeInTheDocument();
  });

  test('Plan is disabled until the planner opens', async () => {
    // given
    let open: (tab: TabState) => void = () => undefined;
    const { sendPrompt } = setup(
      {},
      new Promise<TabState>((resolve) => {
        open = resolve;
      }),
    );
    const button = screen.getByRole('button', { name: 'Plan' });
    // when
    await userEvent.click(button);
    // then
    expect(button).toBeDisabled();
    expect(sendPrompt).not.toHaveBeenCalled();
    await act(async () => {
      open(PLANNER);
      await Promise.resolve();
    });
    expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
  });

  test('Send plan hides Nothing to start until the next answer', async () => {
    // given
    const { emit } = setup();
    await screen.findByTestId('claude-pane');
    emit([]);
    expect(screen.getByText('Nothing to start right now')).toBeInTheDocument();
    // when
    await sendPlan('Vault first');
    // then
    expect(screen.queryByText('Nothing to start right now')).not.toBeInTheDocument();
  });

  test('unmounting stops listening for batches', async () => {
    // given
    const { unmount, unsubscribe } = setup();
    await screen.findByTestId('claude-pane');
    // when
    unmount();
    // then
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  test.each([
    { busy: 'start' as const, label: 'Start 2 selected', busyLabel: 'Starting…' },
    { busy: 'accept' as const, label: 'Add 1 to sprint…', busyLabel: 'Adding…' },
    { busy: 'acceptAndStart' as const, label: 'Add 1 and start…', busyLabel: 'Starting…' },
  ])('$label reads $busyLabel while $busy runs', async ({ busy, label, busyLabel }) => {
    // given
    const options = { selected: ['DIG-41', 'DIG-42'], toAccept: ['DIG-50'], readyCount: 2, busy };
    // when
    setup(options);
    // then
    const batch = within(screen.getByRole('group', { name: 'Batch' }));
    expect(batch.getByRole('button', { name: busyLabel })).toHaveAttribute('aria-busy', 'true');
    expect(batch.queryByRole('button', { name: label })).not.toBeInTheDocument();
    expect(batch.getAllByRole('button').filter((b) => !(b as HTMLButtonElement).disabled)).toEqual([]);
    await screen.findByTestId('claude-pane');
  });

  test('while starting, Start N selected reads Starting… and is disabled', async () => {
    // given
    setup({ selected: ['DIG-41', 'DIG-42'], busy: 'start' });
    // when
    await screen.findByTestId('claude-pane');
    // then
    expect(screen.queryByRole('button', { name: 'Start 2 selected' })).not.toBeInTheDocument();
    const start = screen.getByRole('button', { name: 'Starting…' });
    expect(start).toBeDisabled();
    expect(start).toHaveAttribute('aria-busy', 'true');
  });
});
