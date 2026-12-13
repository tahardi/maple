import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MapleApi } from '@shared/api/mapleApi';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { FindingLesson } from '@shared/types/findings/findingLesson';
import type { LessonSummary } from '@shared/types/learning/lessonSummary';
import { useMaple } from '@renderer/store';
import { FAKE_CONFIG, fakeMaple } from '@renderer/testing/fakeMaple';
import { finding } from '@renderer/testing/findingsFixture';
import { lesson } from '@renderer/testing/lessonFixture';
import { LearnLink } from './LearnLink';

const NOTE = 'Learning/Security/command-injection.md';

const LEARN = 'Learn about this kind of problem';

const KNOWN_LINK = 'Open the lesson on this kind of problem';

function tabOf(id: string, kind: TabState['kind'], cardKey: string | null): TabState {
  return { id, projectKey: 'MPL', kind, cardKey, sessionId: `s-${id}`, worktreePath: null, worktreePaths: [] };
}

function statusOf(tabId: string, dot: TabStatus['dot']): TabStatus {
  return { tabId, dot, sessionAlive: true, exitCode: null, resumeFailed: false, sync: null };
}

function setup(vaultDir: string | null = '/vault', tabs: TabState[] = [tabOf('t1', 'card', 'MPL-20')]) {
  const fromFinding = vi.fn<MapleApi['learning']['fromFinding']>(() =>
    Promise.resolve({ note: NOTE, learningTabId: 'learn-1' }),
  );
  const setActive = vi.fn();
  fakeMaple({ learning: { fromFinding }, tabs: { setActive } });
  useMaple.setState({
    config: { ...FAKE_CONFIG, data: FAKE_CONFIG.data && { ...FAKE_CONFIG.data, vaultDir } },
    tabs,
  });
  return { fromFinding, setActive };
}

async function openMenu(): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name: LEARN }));
  return screen.getByRole('menu');
}

function item(menu: HTMLElement, label: string): HTMLElement {
  return within(menu).getByRole('menuitem', { name: new RegExp(`^${label}`) });
}

const KNOWN = [lesson('command-injection', { hasLesson: true })];

const lessonOf = (mode: FindingLesson['mode']): FindingLesson => ({ note: NOTE, mode, at: '2026-11-13T12:00:00Z' });

describe('LearnLink', () => {
  beforeEach(() => {
    useMaple.setState(useMaple.getInitialState(), true);
  });

  test('the link opens a menu with Learn now and Save for later', async () => {
    // given
    setup();
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={[]} />);
    // when
    const menu = await openMenu();
    // then
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent),
    ).toEqual(['Learn nowOpens Learning, and Claude starts teaching.', 'Save for laterAdds it to your learning list.']);
  });

  test.each<{ label: string; mode: FindingLesson['mode'] }>([
    { label: 'Learn now', mode: 'now' },
    { label: 'Save for later', mode: 'later' },
  ])('$label calls fromFinding', async ({ label, mode }) => {
    // given
    const { fromFinding } = setup();
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={[]} />);
    // when
    await userEvent.click(item(await openMenu(), label));
    // then
    expect(fromFinding).toHaveBeenCalledWith('t1', 'F1', mode);
  });

  test('Claude working disables both choices and says why', async () => {
    // given
    setup();
    render(<LearnLink tabId="t1" finding={finding()} working={true} lessons={[]} />);
    // when
    const menu = await openMenu();
    // then
    expect(item(menu, 'Learn now')).toBeDisabled();
    expect(item(menu, 'Save for later')).toBeDisabled();
    expect(within(menu).getAllByText('Claude is working')).toHaveLength(2);
  });

  test('a busy Learning session disables only Learn now and says why', async () => {
    // given
    setup('/vault', [tabOf('t1', 'card', 'MPL-20'), tabOf('learn-1', 'learning', null)]);
    useMaple.setState({ statuses: { 'learn-1': statusOf('learn-1', 'working') } });
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={[]} />);
    // when
    const menu = await openMenu();
    // then
    expect(item(menu, 'Learn now')).toBeDisabled();
    expect(item(menu, 'Save for later')).toBeEnabled();
    expect(within(menu).getByText('The Learning session is busy')).toBeInTheDocument();
  });

  test('Escape closes the Learn menu', async () => {
    // given
    setup();
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={[]} />);
    await openMenu();
    // when
    await userEvent.keyboard('{Escape}');
    // then
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test.each([
    { name: 'the Learn link', lessons: [], given: finding(), label: LEARN },
    { name: 'the known-class link', lessons: KNOWN, given: finding(), label: KNOWN_LINK },
    { name: 'Open lesson', lessons: [], given: finding({ lesson: lessonOf('later') }), label: 'Open lesson' },
  ])('$name is drawn as a link', ({ lessons, given, label }) => {
    // given
    setup();
    // when
    render(<LearnLink tabId="t1" finding={given} working={false} lessons={lessons} />);
    // then
    expect(screen.getByRole('button', { name: label })).toHaveAttribute('data-variant', 'link');
  });

  test('Open lesson shows Opening… while it waits', async () => {
    // given
    setup();
    fakeMaple({ tabs: { openLearning: vi.fn(() => new Promise<TabState>(() => undefined)), setActive: vi.fn() } });
    render(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf('later') })} working={false} lessons={[]} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Open lesson' }));
    // then
    expect(screen.getByRole('button', { name: 'Opening…' })).toBeDisabled();
  });

  test('a failed Open lesson shows its error', async () => {
    // given
    setup();
    fakeMaple({
      tabs: { openLearning: vi.fn(() => Promise.reject(new Error('opening learning tab: no project'))) },
    });
    render(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf('later') })} working={false} lessons={[]} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Open lesson' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('opening learning tab: no project');
  });

  test('shows nothing without a vaultDir', () => {
    // given
    setup(null);
    // when
    const { container } = render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={[]} />);
    // then
    expect(container).toBeEmptyDOMElement();
  });

  test.each<{ mode: FindingLesson['mode']; line: string }>([
    { mode: 'later', line: 'Saved for later' },
    { mode: 'now', line: 'Lesson started' },
  ])('a $mode lesson shows $line with Open lesson', ({ mode, line }) => {
    // given
    setup();
    // when
    render(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf(mode) })} working={false} lessons={[]} />);
    // then
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open lesson' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: LEARN })).not.toBeInTheDocument();
  });

  test('a lesson saved for later still offers Learn now', async () => {
    // given
    const { fromFinding } = setup();
    render(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf('later') })} working={false} lessons={[]} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Learn now' }));
    // then
    expect(fromFinding).toHaveBeenCalledWith('t1', 'F1', 'now');
  });

  test.each([
    { name: 'Claude is working', working: true, dot: 'idle' as const, reason: 'Claude is working' },
    {
      name: 'the Learning session is busy',
      working: false,
      dot: 'working' as const,
      reason: 'The Learning session is busy',
    },
  ])('Learn now after Save for later is disabled when $name', ({ working, dot, reason }) => {
    // given
    setup('/vault', [tabOf('t1', 'card', 'MPL-20'), tabOf('learn-1', 'learning', null)]);
    useMaple.setState({ statuses: { 'learn-1': statusOf('learn-1', dot) } });
    // when
    render(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf('later') })} working={working} lessons={[]} />);
    // then
    expect(screen.getByRole('button', { name: 'Learn now' })).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
  });

  test('a lesson already started offers no Learn now', () => {
    // given
    setup();
    // when
    render(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf('now') })} working={false} lessons={[]} />);
    // then
    expect(screen.queryByRole('button', { name: 'Learn now' })).not.toBeInTheDocument();
  });

  test('Save for later shows Saved for later with Open lesson', async () => {
    // given
    setup();
    const { rerender } = render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={[]} />);
    await userEvent.click(item(await openMenu(), 'Save for later'));
    // when
    rerender(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf('later') })} working={false} lessons={[]} />);
    // then
    expect(screen.getByText('Saved for later')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open lesson' })).toBeInTheDocument();
  });

  test('Learn now opens the Learning tab on the note', async () => {
    // given
    const { setActive } = setup();
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={[]} />);
    // when
    await userEvent.click(item(await openMenu(), 'Learn now'));
    // then
    await waitFor(() => {
      expect(useMaple.getState().activeTabId).toBe('learn-1');
    });
    expect(useMaple.getState().lessonNote).toBe(NOTE);
    expect(setActive).toHaveBeenCalledWith('learn-1');
  });

  test('Open lesson opens the Learning tab when none is open', async () => {
    // given
    setup();
    render(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf('later') })} working={false} lessons={[]} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Open lesson' }));
    // then
    await waitFor(() => {
      expect(useMaple.getState().activeTabId).toBe('learning-MPL');
    });
    expect(useMaple.getState().lessonNote).toBe(NOTE);
  });

  test('Open lesson shows the note in the open Learning tab', async () => {
    // given
    const openLearning = vi.fn();
    fakeMaple({ tabs: { openLearning, setActive: vi.fn() } });
    useMaple.setState({
      config: { ...FAKE_CONFIG, data: FAKE_CONFIG.data && { ...FAKE_CONFIG.data, vaultDir: '/vault' } },
      tabs: [tabOf('t1', 'card', 'MPL-20'), tabOf('learn-1', 'learning', null)],
    });
    render(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf('later') })} working={false} lessons={[]} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Open lesson' }));
    // then
    expect(useMaple.getState().activeTabId).toBe('learn-1');
    expect(useMaple.getState().lessonNote).toBe(NOTE);
    expect(openLearning).not.toHaveBeenCalled();
  });

  test('shows the error when saving fails', async () => {
    // given
    const { fromFinding } = setup();
    fromFinding.mockRejectedValueOnce(new Error('starting lesson: the Learning session is not running'));
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={[]} />);
    // when
    await userEvent.click(item(await openMenu(), 'Learn now'));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('the Learning session is not running');
  });

  test('a chosen item shows Saving… on the link while it waits', async () => {
    // given
    const { fromFinding } = setup();
    fromFinding.mockReturnValueOnce(new Promise(() => undefined));
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={[]} />);
    // when
    await userEvent.click(item(await openMenu(), 'Save for later'));
    // then
    const link = screen.getByRole('button', { name: 'Saving…' });
    expect(link).toBeDisabled();
    expect(link).toHaveAttribute('aria-busy', 'true');
  });

  test('a class with a lesson shows Open the lesson on this kind of problem with no menu', async () => {
    // given
    const { fromFinding } = setup();
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={KNOWN} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: KNOWN_LINK }));
    // then
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: LEARN })).not.toBeInTheDocument();
    expect(fromFinding).toHaveBeenCalledWith('t1', 'F1', 'now');
    await waitFor(() => {
      expect(useMaple.getState().activeTabId).toBe('learn-1');
    });
    expect(useMaple.getState().lessonNote).toBe(NOTE);
  });

  test.each<{ name: string; lessons: LessonSummary[] }>([
    { name: 'the class has no lesson', lessons: [lesson('path-traversal', { hasLesson: true })] },
    { name: 'the note has no lesson section', lessons: [lesson('command-injection', { hasLesson: false })] },
  ])('offers the Learn link when $name', ({ lessons }) => {
    // given
    setup();
    // when
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={lessons} />);
    // then
    expect(screen.getByRole('button', { name: LEARN })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: KNOWN_LINK })).not.toBeInTheDocument();
  });

  test.each<{ name: string; working: boolean; learningDot: TabStatus['dot']; reason: string }>([
    { name: 'the card is working', working: true, learningDot: 'idle', reason: 'Claude is working' },
    {
      name: 'the Learning session is working',
      working: false,
      learningDot: 'working',
      reason: 'The Learning session is busy',
    },
  ])('disables the known-class link with a reason when $name', ({ working, learningDot, reason }) => {
    // given
    setup('/vault', [tabOf('t1', 'card', 'MPL-20'), tabOf('learn-1', 'learning', null)]);
    useMaple.setState({ statuses: { 'learn-1': statusOf('learn-1', learningDot) } });
    // when
    render(<LearnLink tabId="t1" finding={finding()} working={working} lessons={KNOWN} />);
    // then
    expect(screen.getByRole('button', { name: KNOWN_LINK })).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
  });

  test('the known-class link shows Opening… while it waits', async () => {
    // given
    const { fromFinding } = setup();
    fromFinding.mockReturnValueOnce(new Promise(() => undefined));
    render(<LearnLink tabId="t1" finding={finding()} working={false} lessons={KNOWN} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: KNOWN_LINK }));
    // then
    expect(screen.getByRole('button', { name: 'Opening…' })).toBeDisabled();
  });

  test('a saved lesson in a known class shows one Open lesson that opens the saved note', async () => {
    // given
    const { fromFinding } = setup();
    render(<LearnLink tabId="t1" finding={finding({ lesson: lessonOf('later') })} working={false} lessons={KNOWN} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Open lesson' }));
    // then
    expect(screen.getByText('Saved for later')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: KNOWN_LINK })).not.toBeInTheDocument();
    expect(fromFinding).not.toHaveBeenCalled();
    expect(useMaple.getState().lessonNote).toBe(NOTE);
  });
});
