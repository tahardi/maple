import type { MapleApi } from '@shared/api/mapleApi';
import type { TabState } from '@shared/types/tabs/tabState';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '@renderer/store';
import type { VaultNote } from '@shared/types/files/vaultNote';
import type { VaultHit } from '@shared/types/vault/vaultHit';
import type { VaultInfo } from '@shared/types/vault/vaultInfo';
import type { VaultListing } from '@shared/types/vault/vaultListing';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { VaultTab } from './VaultTab';

vi.mock('@renderer/card/viewer/editor/monacoSetup', () => ({}));

vi.mock('../claude/ClaudePane', () => ({
  ClaudePane: ({ tabId }: { tabId: string }) => <div data-testid="claude-pane">{tabId}</div>,
}));

vi.mock('@monaco-editor/react', () => ({
  useMonaco: () => null,
  Editor: () => <div data-testid="editor" />,
  DiffEditor: () => <div data-testid="diff-editor" />,
}));

const vaultTab: TabState = {
  id: 'v1',
  projectKey: 'BEAR',
  kind: 'vault',
  cardKey: null,
  sessionId: 's-v1',
  worktreePath: null,
  worktreePaths: [],
};

function fakeVault(vault: Partial<MapleApi['vault']> = {}) {
  const now = new Date().toISOString();
  const changed: { value: () => void } = { value: () => undefined };
  const read = vi.fn(() => Promise.resolve('## Findings'));
  const before = vi.fn(() => Promise.resolve('## Draft\n'));
  const written = vi.fn(() => Promise.resolve(['personal/Inbox.md']));
  const list = vi.fn(() =>
    Promise.resolve(
      listing([
        { path: 'personal/Inbox.md', modifiedAt: now },
        { path: 'personal/Projects/Maple/Spike.md', modifiedAt: now },
      ]),
    ),
  );
  fakeMaple({
    vault: {
      list,
      written,
      read,
      before,
      onChanged: (cb) => {
        changed.value = cb;
        return vi.fn();
      },
      ...vault,
    },
  });
  return { read, before, written, list, changed };
}

const VAULTS = [
  { name: 'personal', shared: false, recall: true, save: true },
  { name: 'tech', shared: true, recall: true, save: false },
];

function listing(notes: VaultNote[], vaults: VaultInfo[] = VAULTS): VaultListing {
  return { vaults, notes };
}

const SPIKE_HIT: VaultHit = {
  path: 'personal/Projects/Maple/Spike.md',
  title: 'Spike',
  heading: 'Findings',
  snippet: 'it works',
};

async function searchFor(query: string) {
  const box = screen.getByRole('searchbox', { name: 'Search vaults' });
  await userEvent.clear(box);
  await userEvent.type(box, `${query}{Enter}`);
}

async function openVault() {
  await userEvent.click(await screen.findByText('personal'));
}

function row(name: string) {
  const li = screen.getByText(name, { selector: 'li span' }).closest('li');
  if (li === null) {
    throw new Error(`finding tree row ${name}`);
  }
  return li;
}

function dragOnto(note: string, target: HTMLElement) {
  fireEvent.dragStart(row(note));
  fireEvent.dragOver(target);
  fireEvent.drop(target);
  fireEvent.dragEnd(row(note));
}

describe('VaultTab', () => {
  beforeEach(() => {
    localStorage.clear();
    useMaple.setState(useMaple.getInitialState(), true);
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn(function ResizeObserver() {
        return { observe: vi.fn(), disconnect: vi.fn() };
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('shows the top level of the vault with folders closed', async () => {
    // given
    fakeVault();
    // when
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // then
    expect(await screen.findByText('Projects')).toBeInTheDocument();
    expect(screen.getByText('Projects').parentElement).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Inbox.md')).toBeInTheDocument();
    expect(screen.queryByText('Spike.md')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'All files' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Changed/ })).not.toBeInTheDocument();
  });

  test('shows each vault as a top-level folder, even an empty one', async () => {
    // given
    fakeVault();
    // when
    render(<VaultTab tab={vaultTab} />);
    // then
    expect(await screen.findByText('personal')).toBeInTheDocument();
    expect(screen.getByText('tech')).toBeInTheDocument();
    expect(screen.queryByText('Inbox.md')).not.toBeInTheDocument();
  });

  test('marks a shared vault folder with a Shared badge', async () => {
    // given
    fakeVault();
    // when
    render(<VaultTab tab={vaultTab} />);
    // then
    expect(await screen.findByText('Shared')).toBeInTheDocument();
    expect(row('tech')).toHaveTextContent('techShared');
    expect(row('personal')).not.toHaveTextContent('Shared');
  });

  test('marks a vault folder with recall off with a No recall badge', async () => {
    // given
    const list = vi.fn(() =>
      Promise.resolve(
        listing(
          [],
          [
            { name: 'personal', shared: false, recall: false, save: true },
            { name: 'infra', shared: false, recall: true, save: false },
            { name: 'tech', shared: true, recall: false, save: false },
          ],
        ),
      ),
    );
    fakeVault({ list });
    // when
    render(<VaultTab tab={vaultTab} />);
    // then
    expect(await screen.findAllByText('No recall')).toHaveLength(2);
    expect(row('personal').textContent).toBe('personalNo recall');
    expect(row('tech').textContent).toBe('techSharedNo recall');
    expect(row('infra')).not.toHaveTextContent('No recall');
  });

  test('shows why the vaults cannot be read', async () => {
    // given
    const list = vi.fn(() =>
      Promise.reject(new Error("reading vaults: anchorhold is not installed or not on Maple's PATH")),
    );
    fakeVault({ list });
    // when
    render(<VaultTab tab={vaultTab} />);
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "reading vaults: anchorhold is not installed or not on Maple's PATH",
    );
  });

  test('a whole vault cannot be dragged and says why', async () => {
    // given
    const renameFolder = vi.fn(() => Promise.resolve());
    fakeVault({ renameFolder });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('tech');
    // when
    const started = fireEvent.dragStart(row('personal'));
    // then
    expect(started).toBe(false);
    expect(await screen.findByRole('alert')).toHaveTextContent('moving folder: a whole vault cannot move');
    expect(renameFolder).not.toHaveBeenCalled();
  });

  test('creating a note with no folder picked and no private vault says why', async () => {
    // given
    const createNote = vi.fn(() => Promise.resolve());
    const list = vi.fn(() => Promise.resolve(listing([], [{ name: 'tech', shared: true, recall: true, save: false }])));
    fakeVault({ createNote, list });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('tech');
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    // when
    await userEvent.keyboard('Plan{Enter}');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'creating note: anchorhold lists no private vault, so pick a vault folder first',
    );
    expect(createNote).not.toHaveBeenCalled();
    expect(document.querySelector('li[aria-current]')).toBeNull();
  });

  test('opens a note with no Changes button, ready to edit', async () => {
    // given
    const { before } = fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    await userEvent.click(await screen.findByText('Inbox.md'));
    // then
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Changes' })).not.toBeInTheDocument();
    expect(before).not.toHaveBeenCalled();
  });

  test('clicking a note opens it as Markdown', async () => {
    // given
    const { read } = fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    // when
    await userEvent.click(screen.getByText('Spike.md'));
    // then
    expect(await screen.findByRole('heading', { name: 'Findings' })).toBeInTheDocument();
    expect(read).toHaveBeenCalledWith('personal/Projects/Maple/Spike.md');
  });

  test('the tree updates when the vault changes', async () => {
    // given
    const { list, changed } = fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Inbox.md');
    list.mockResolvedValue(
      listing([
        { path: 'personal/Inbox.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
        { path: 'personal/New.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
      ]),
    );
    // when
    act(() => {
      changed.value();
    });
    // then
    expect(await screen.findByText('New.md')).toBeInTheDocument();
  });

  test('closing the active note shows the last open note', async () => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    await userEvent.click(screen.getByText('Spike.md'));
    await userEvent.click(screen.getByText('Inbox.md'));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close vault:personal/Inbox.md' }));
    // then
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label'))).toEqual(['Spike.md']);
    expect(screen.getByRole('tab', { name: 'Spike.md' })).toHaveAttribute('aria-selected', 'true');
  });

  test('Close others on a note tab keeps only that note open and active', async () => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    await userEvent.click(screen.getByText('Spike.md'));
    await userEvent.click(screen.getByText('Inbox.md'));
    // when
    fireEvent.contextMenu(screen.getByRole('tab', { name: 'Spike.md' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Close others' }));
    // then
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label'))).toEqual(['Spike.md']);
    expect(screen.getByRole('tab', { name: 'Spike.md' })).toHaveAttribute('aria-selected', 'true');
  });

  test('Close all on a note tab empties the viewer', async () => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    // when
    fireEvent.contextMenu(screen.getByRole('tab', { name: 'Inbox.md' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Close all' }));
    // then
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  test('shows the Claude pane for the tab', () => {
    // given
    fakeVault();
    // when
    render(<VaultTab tab={vaultTab} />);
    // then
    expect(within(screen.getByTestId('claude-slot')).getByTestId('claude-pane')).toHaveTextContent('v1');
  });

  test('uses saved split sizes', () => {
    // given
    fakeVault();
    localStorage.setItem('maple.split.vaultTree', '300');
    localStorage.setItem('maple.split.vaultClaude', '40');
    // when
    render(<VaultTab tab={vaultTab} />);
    // then
    expect(screen.getByTestId('claude-slot')).toHaveStyle({ width: '40%' });
    expect(screen.getByTestId('tree-slot')).toHaveStyle({ width: '300px' });
  });

  test('shows a resize handle on each side of the viewer', () => {
    // given
    fakeVault();
    // when
    render(<VaultTab tab={vaultTab} />);
    // then
    expect(screen.getAllByRole('separator').map((s) => s.getAttribute('aria-label'))).toEqual([
      'Resize file tree',
      'Resize Claude pane',
    ]);
  });

  test('+ Note puts a name box in the selected folder, and Enter creates the note and opens it in Edit mode', async () => {
    // given
    const createNote = vi.fn(() => Promise.resolve());
    const { list } = fakeVault({ createNote });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    list.mockResolvedValue(listing([{ path: 'personal/Projects/Plan.md', modifiedAt: '2026-10-23T12:00:00.000Z' }]));
    // when
    await userEvent.keyboard('Plan{Enter}');
    // then
    expect(createNote).toHaveBeenCalledWith('personal/Projects/Plan.md');
    expect(await screen.findByTestId('editor')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Plan.md' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('textbox', { name: 'New note name' })).not.toBeInTheDocument();
  });

  test('Escape removes the name box without creating anything', async () => {
    // given
    const createNote = vi.fn(() => Promise.resolve());
    fakeVault({ createNote });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Inbox.md');
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    // when
    await userEvent.keyboard('Plan{Escape}');
    // then
    expect(screen.queryByRole('textbox', { name: 'New note name' })).not.toBeInTheDocument();
    expect(createNote).not.toHaveBeenCalled();
  });

  test('+ Folder creates the folder and keeps it in the tree while it is empty', async () => {
    // given
    const createFolder = vi.fn(() => Promise.resolve());
    fakeVault({ createFolder });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByRole('button', { name: '+ Folder' }));
    // when
    await userEvent.keyboard('Ideas{Enter}');
    // then
    expect(createFolder).toHaveBeenCalledWith('personal/Projects/Ideas');
    expect(await screen.findByText('Ideas')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'New folder name' })).not.toBeInTheDocument();
  });

  test.each([
    {
      from: 'the menu',
      open: async () => {
        fireEvent.contextMenu(screen.getByText('Inbox.md', { selector: 'li span' }));
        await userEvent.click(screen.getByRole('menuitem', { name: 'Move to trash…' }));
      },
    },
    {
      from: 'the Delete key',
      open: async () => {
        await userEvent.keyboard('{Delete}');
      },
    },
  ])('trashing from $from asks with a danger confirm that names the note', async ({ open }) => {
    // given
    const trash = vi.fn(() => Promise.resolve());
    fakeVault({ trash });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    // when
    await open();
    // then
    const dialog = screen.getByRole('dialog', { name: 'Move Inbox.md to trash?' });
    expect(dialog).toHaveTextContent('The note goes to the system trash.');
    expect(within(dialog).getByRole('button', { name: 'Move to trash' })).toHaveAttribute('data-variant', 'danger');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trash).not.toHaveBeenCalled();
  });

  test('Move to trash trashes the note, closes its tab, and drops it from the tree', async () => {
    // given
    const { list } = fakeVault();
    const trash = vi.fn(() => {
      list.mockResolvedValue(
        listing([{ path: 'personal/Projects/Maple/Spike.md', modifiedAt: '2026-10-23T12:00:00.000Z' }]),
      );
      return Promise.resolve();
    });
    fakeVault({ trash, list });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    fireEvent.contextMenu(screen.getByText('Inbox.md', { selector: 'li span' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Move to trash…' }));
    // when
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Move to trash' }));
    // then
    expect(trash).toHaveBeenCalledWith('personal/Inbox.md');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Inbox.md')).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('tab', { name: 'Inbox.md' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('shows why moving a note to the trash failed', async () => {
    // given
    const trash = vi.fn(() => Promise.reject(new Error('trashing note: path is outside the vault')));
    fakeVault({ trash });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Move to trash…' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Move to trash' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('trashing note: path is outside the vault');
    expect(screen.getByText('Inbox.md')).toBeInTheDocument();
  });

  test('a later trash clears the notice from an earlier failure', async () => {
    // given
    const createNote = vi.fn(() => Promise.reject(new Error('creating note: a note with that name already exists')));
    fakeVault({ createNote });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Inbox.md');
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    await userEvent.keyboard('Inbox{Enter}');
    await screen.findByRole('alert');
    // when
    fireEvent.contextMenu(screen.getByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Move to trash…' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Move to trash' }));
    // then
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  test('Move to trash is disabled while the note has unsaved edits', async () => {
    // given
    fakeVault();
    useMaple.getState().setDraft('v1', 'vault:personal/Inbox.md', { text: '# Edited', disk: '# Inbox' });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    // then
    const item = screen.getByRole('menuitem', { name: /Move to trash/ });
    expect(item).toBeDisabled();
    expect(within(item).getByText('Save or discard your edits first')).toBeInTheDocument();
  });

  test.each([
    { name: 'adds .md to a name without it', typed: 'Plan', made: 'personal/Projects/Maple/Plan.md' },
    { name: 'keeps a name that already ends in .md', typed: 'Plan.md', made: 'personal/Projects/Maple/Plan.md' },
  ])('+ Note after clicking a note creates in its folder and $name', async ({ typed, made }) => {
    // given
    const createNote = vi.fn(() => Promise.resolve());
    fakeVault({ createNote });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    await userEvent.click(screen.getByText('Spike.md', { selector: 'li span' }));
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    // when
    await userEvent.keyboard(`${typed}{Enter}`);
    // then
    expect(createNote).toHaveBeenCalledWith(made);
  });

  test('shows why creating a note failed', async () => {
    // given
    const createNote = vi.fn(() => Promise.reject(new Error('creating note: a note with that name already exists')));
    fakeVault({ createNote });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Inbox.md');
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    // when
    await userEvent.keyboard('Inbox{Enter}');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('creating note: a note with that name already exists');
    expect(createNote).toHaveBeenCalledWith('personal/Inbox.md');
  });

  test('names the default save vault as where new items go until a folder is clicked', async () => {
    // given
    fakeVault();
    // when
    render(<VaultTab tab={vaultTab} />);
    // then
    expect(await screen.findByText('New items go in personal (default)')).toBeInTheDocument();
    expect(screen.getByText('personal', { selector: 'li span' }).parentElement).toHaveAttribute(
      'aria-current',
      'location',
    );
  });

  test('clicking a folder highlights it and names it as where new items go', async () => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    await userEvent.click(await screen.findByText('Projects'));
    // then
    expect(screen.getByText('New items go in personal/Projects')).toBeInTheDocument();
    expect(screen.getByText('Projects').parentElement).toHaveAttribute('aria-current', 'location');
    expect(screen.getByText('personal', { selector: 'li span' }).parentElement).not.toHaveAttribute('aria-current');
  });

  test('clicking a note makes its folder the target', async () => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    // when
    await userEvent.click(screen.getByText('Spike.md', { selector: 'li span' }));
    // then
    expect(screen.getByText('New items go in personal/Projects/Maple')).toBeInTheDocument();
    expect(screen.getByText('Maple').parentElement).toHaveAttribute('aria-current', 'location');
  });

  test('asks for a folder when anchorhold names no save vault', async () => {
    // given
    const list = vi.fn(() => Promise.resolve(listing([], [{ name: 'tech', shared: true, recall: true, save: false }])));
    fakeVault({ list });
    // when
    render(<VaultTab tab={vaultTab} />);
    // then
    expect(await screen.findByText('Pick a folder for new items')).toBeInTheDocument();
  });

  test('Change picks the folder new items go in from every vault and folder', async () => {
    // given
    const createNote = vi.fn(() => Promise.resolve());
    fakeVault({ createNote });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('New items go in personal (default)');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Change…' }));
    const picker = screen.getByRole('dialog', { name: 'Pick a folder for new items' });
    const inTarget = screen.getByText('New items go in personal (default)').parentElement?.contains(picker);
    const options = within(picker)
      .getAllByRole('option')
      .map((o) => o.textContent);
    await userEvent.type(within(picker).getByPlaceholderText('Find a vault or folder'), 'tech{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    await userEvent.keyboard('Plan{Enter}');
    // then
    expect(inTarget).toBe(false);
    expect(options).toEqual(['personal', 'personal/Projects', 'personal/Projects/Maple', 'tech']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('New items go in tech')).toBeInTheDocument();
    expect(createNote).toHaveBeenCalledWith('tech/Plan.md');
  });

  test('a folder picked with Change stays the target when folders and notes are clicked in the tree', async () => {
    // given
    const createNote = vi.fn(() => Promise.resolve());
    fakeVault({ createNote });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('New items go in personal (default)');
    await userEvent.click(screen.getByRole('button', { name: 'Change…' }));
    await userEvent.keyboard('tech{Enter}');
    // when
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Inbox.md'));
    // then
    expect(screen.getByText('New items go in tech')).toBeInTheDocument();
    expect(row('tech')).toHaveAttribute('aria-current', 'location');
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    await userEvent.keyboard('Plan{Enter}');
    expect(createNote).toHaveBeenCalledWith('tech/Plan.md');
  });

  test('keeps + Note and + Folder in the footer below the tree', async () => {
    // given
    fakeVault();
    // when
    render(<VaultTab tab={vaultTab} />);
    const target = await screen.findByText('New items go in personal (default)');
    // then
    const footer = screen.getByTestId('vault-footer');
    expect(footer).toContainElement(screen.getByRole('button', { name: '+ Note' }));
    expect(footer).toContainElement(screen.getByRole('button', { name: '+ Folder' }));
    expect(footer).toContainElement(target);
    expect(row('personal').compareDocumentPosition(footer)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  test('searching the vaults shows matches in place of the tree and opens the one clicked', async () => {
    // given
    const search = vi.fn(() => Promise.resolve([SPIKE_HIT]));
    const { read } = fakeVault({ search });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('personal');
    // when
    await searchFor(' spike ');
    const results = await screen.findByRole('region', { name: 'Search results' });
    await userEvent.click(await within(results).findByRole('button', { name: 'Spike in personal/Projects/Maple' }));
    // then
    expect(search).toHaveBeenCalledWith('spike');
    expect(within(results).getByRole('heading', { name: '1 match' })).toBeInTheDocument();
    expect(within(results).getByText('Findings')).toBeInTheDocument();
    expect(within(results).getByText('it works')).toBeInTheDocument();
    expect(screen.getByText('personal', { selector: 'li span' })).not.toBeVisible();
    await waitFor(() => {
      expect(read).toHaveBeenCalledWith('personal/Projects/Maple/Spike.md');
    });
  });

  test('the button on a match adds the note to the notes window', async () => {
    // given
    const popOut = vi.fn(() => Promise.resolve());
    fakeVault({ popOut, search: () => Promise.resolve([{ ...SPIKE_HIT, title: '' }]) });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('personal');
    await searchFor('spike');
    // when
    await userEvent.click(
      await screen.findByRole('button', { name: 'Open Spike in personal/Projects/Maple in notes window' }),
    );
    // then
    expect(popOut).toHaveBeenCalledWith('personal/Projects/Maple/Spike.md');
  });

  test('Clear search brings the tree back', async () => {
    // given
    fakeVault({ search: () => Promise.resolve([]) });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await searchFor('nothing');
    await screen.findByRole('heading', { name: 'No matches' });
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    // then
    expect(screen.queryByRole('region', { name: 'Search results' })).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search vaults' })).toHaveValue('');
    expect(screen.getByText('Inbox.md')).toBeVisible();
  });

  test.each([
    { name: 'Escape', keys: '{Escape}' },
    { name: 'emptying the box', keys: '{Backspace}' },
  ])('$name clears the search', async ({ keys }) => {
    // given
    fakeVault({ search: () => Promise.resolve([SPIKE_HIT]) });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('personal');
    await searchFor('x');
    await screen.findByRole('heading', { name: '1 match' });
    // when
    await userEvent.keyboard(keys);
    // then
    expect(screen.queryByRole('region', { name: 'Search results' })).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search vaults' })).toHaveValue('');
  });

  test('only the latest search updates the results', async () => {
    // given
    const answer: { first: (hits: VaultHit[]) => void } = { first: () => undefined };
    const first = new Promise<VaultHit[]>((resolve) => {
      answer.first = resolve;
    });
    const search = vi.fn((query: string) => (query === 'a' ? first : Promise.resolve([SPIKE_HIT, SPIKE_HIT])));
    fakeVault({ search });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('personal');
    await searchFor('a');
    expect(screen.getByRole('heading', { name: 'Searching…' })).toBeInTheDocument();
    await searchFor('b');
    await screen.findByRole('heading', { name: '2 matches' });
    // when
    await act(async () => {
      answer.first([]);
      await first;
    });
    // then
    expect(screen.getByRole('heading', { name: '2 matches' })).toBeInTheDocument();
  });

  test('a search cleared while it runs does not come back when it answers', async () => {
    // given
    const answer: { hits: (hits: VaultHit[]) => void } = { hits: () => undefined };
    const answered = new Promise<VaultHit[]>((resolve) => {
      answer.hits = resolve;
    });
    fakeVault({ search: () => answered });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('personal');
    await searchFor('spike');
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    // when
    await act(async () => {
      answer.hits([SPIKE_HIT]);
      await answered;
    });
    // then
    expect(screen.queryByRole('region', { name: 'Search results' })).not.toBeInTheDocument();
  });

  test('Enter on a box holding only spaces searches nothing', async () => {
    // given
    const search = vi.fn(() => Promise.resolve([]));
    fakeVault({ search });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('personal');
    // when
    await searchFor('   ');
    // then
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByText('personal', { selector: 'li span' })).toBeVisible();
  });

  test('shows why a search failed', async () => {
    // given
    fakeVault({ search: () => Promise.reject(new Error('searching vaults: no index')) });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('personal');
    // when
    await searchFor('spike');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('searching vaults: no index');
  });

  test('+ Note clears the search so its name box shows in the tree', async () => {
    // given
    fakeVault({ search: () => Promise.resolve([SPIKE_HIT]) });
    render(<VaultTab tab={vaultTab} />);
    await screen.findByText('personal');
    await searchFor('spike');
    await screen.findByRole('heading', { name: '1 match' });
    // when
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    // then
    expect(screen.queryByRole('region', { name: 'Search results' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'New note name' })).toBeVisible();
  });

  test('F2 clears the search so the rename box shows in the tree', async () => {
    // given
    fakeVault({ search: () => Promise.resolve([{ ...SPIKE_HIT, path: 'personal/Inbox.md', title: 'Inbox' }]) });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await searchFor('inbox');
    await userEvent.click(await screen.findByRole('button', { name: 'Inbox in personal' }));
    // when
    fireEvent.keyDown(screen.getByTestId('tree-slot'), { key: 'F2' });
    // then
    expect(screen.getByRole('textbox', { name: 'New name for personal/Inbox.md' })).toBeVisible();
  });

  test.each([
    { button: '+ Note', placeholder: 'Note name in personal/Projects' },
    { button: '+ Folder', placeholder: 'Folder name in personal/Projects' },
  ])('$button names the target folder in the name box', async ({ button, placeholder }) => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    // when
    await userEvent.click(screen.getByRole('button', { name: button }));
    // then
    expect(screen.getByPlaceholderText(placeholder)).toHaveFocus();
  });

  test('Rename renames the note and keeps its tab open under the new name', async () => {
    // given
    const { list } = fakeVault();
    const rename = vi.fn(() => {
      list.mockResolvedValue(listing([{ path: 'personal/Ideas.md', modifiedAt: '2026-10-23T12:00:00.000Z' }]));
      return Promise.resolve();
    });
    fakeVault({ rename, list });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    fireEvent.contextMenu(screen.getByText('Inbox.md', { selector: 'li span' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    await userEvent.clear(screen.getByRole('textbox', { name: 'New name for personal/Inbox.md' }));
    // when
    await userEvent.keyboard('Ideas{Enter}');
    // then
    expect(rename).toHaveBeenCalledWith('personal/Inbox.md', 'personal/Ideas.md');
    expect(await screen.findByRole('tab', { name: 'Ideas.md' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Inbox.md' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'New name for personal/Inbox.md' })).not.toBeInTheDocument();
  });

  test('shows why renaming a note failed and keeps the rename box', async () => {
    // given
    const rename = vi.fn(() => Promise.reject(new Error('renaming note: a note with that name already exists')));
    fakeVault({ rename });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    await userEvent.clear(screen.getByRole('textbox', { name: 'New name for personal/Inbox.md' }));
    // when
    await userEvent.keyboard('Taken{Enter}');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('renaming note: a note with that name already exists');
    expect(screen.getByRole('textbox', { name: 'New name for personal/Inbox.md' })).toBeInTheDocument();
  });

  test('F2 on the tree starts renaming the active note', async () => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    // when
    await userEvent.keyboard('{F2}');
    // then
    expect(screen.getByRole('textbox', { name: 'New name for personal/Inbox.md' })).toHaveValue('Inbox');
  });

  test('Delete on the tree moves the active note to the trash', async () => {
    // given
    const trash = vi.fn(() => Promise.resolve());
    fakeVault({ trash });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    await userEvent.keyboard('{Delete}');
    // when
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Move to trash' }));
    // then
    expect(trash).toHaveBeenCalledWith('personal/Inbox.md');
  });

  test('cancelling Move to trash keeps the note', async () => {
    // given
    const trash = vi.fn(() => Promise.resolve());
    fakeVault({ trash });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    await userEvent.keyboard('{Delete}');
    // when
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    // then
    expect(trash).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Inbox.md', { selector: 'li span' })).toBeInTheDocument();
  });

  test('Delete in a name box does not trash the active note', async () => {
    // given
    const trash = vi.fn(() => Promise.resolve());
    fakeVault({ trash });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    // when
    await userEvent.keyboard('Plan{Delete}');
    // then
    expect(trash).not.toHaveBeenCalled();
  });

  test('Duplicate opens the copy', async () => {
    // given
    const duplicate = vi.fn(() => Promise.resolve('personal/Inbox 1.md'));
    fakeVault({ duplicate });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    // then
    expect(duplicate).toHaveBeenCalledWith('personal/Inbox.md');
    expect(await screen.findByRole('tab', { name: 'Inbox 1.md' })).toBeInTheDocument();
  });

  test('Copy path puts the vault path on the clipboard', async () => {
    // given
    fakeVault();
    const user = userEvent.setup();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await user.click(await screen.findByText('Projects'));
    await user.click(screen.getByText('Maple'));
    // when
    fireEvent.contextMenu(screen.getByText('Spike.md'));
    await user.click(screen.getByRole('menuitem', { name: 'Copy path' }));
    // then
    await waitFor(async () => {
      expect(await navigator.clipboard.readText()).toBe('personal/Projects/Maple/Spike.md');
    });
  });

  test('Open in Obsidian asks main to open the note', async () => {
    // given
    const openInObsidian = vi.fn(() => Promise.resolve());
    fakeVault({ openInObsidian });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Open in Obsidian' }));
    // then
    expect(openInObsidian).toHaveBeenCalledWith('personal/Inbox.md');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('the button on a note row adds it to the notes window', async () => {
    // given
    const popOut = vi.fn(() => Promise.resolve());
    fakeVault({ popOut });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Open Inbox in notes window' }));
    // then
    expect(popOut).toHaveBeenCalledWith('personal/Inbox.md');
    expect(screen.queryByRole('tab', { name: 'Inbox.md' })).not.toBeInTheDocument();
  });

  test('lists notes you opened under Recent, newest first, and reopens them from there', async () => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    await userEvent.click(screen.getByText('Spike.md', { selector: 'li span' }));
    const recent = within(screen.getByRole('region', { name: 'Recent notes' }));
    // when
    await userEvent.click(recent.getByRole('button', { name: 'Inbox in personal' }));
    // then
    expect(recent.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Inboxpersonal↗',
      'Spikepersonal/Projects/Maple↗',
    ]);
    expect(screen.getByRole('tab', { name: 'Inbox.md' })).toHaveAttribute('aria-selected', 'true');
  });

  test('Ctrl+P opens a note by name', async () => {
    // given
    fakeVault();
    useMaple.setState({ activeTabId: vaultTab.id });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    await userEvent.keyboard('{Control>}p{/Control}');
    await userEvent.keyboard('spike{Enter}');
    // then
    expect(await screen.findByRole('tab', { name: 'Spike.md' })).toHaveAttribute('aria-selected', 'true');
  });

  test.each([
    { name: 'Ctrl+P does nothing while another tab is active', activeTabId: 'other', keys: '{Control>}p{/Control}' },
    {
      name: 'Ctrl+Shift+F does not open the note finder',
      activeTabId: vaultTab.id,
      keys: '{Control>}{Shift>}f{/Shift}{/Control}',
    },
  ])('$name', async ({ activeTabId, keys }) => {
    // given
    fakeVault();
    useMaple.setState({ activeTabId });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    await userEvent.keyboard(keys);
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('Escape closes the note finder without opening a note', async () => {
    // given
    fakeVault();
    useMaple.setState({ activeTabId: vaultTab.id });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.keyboard('{Control>}p{/Control}');
    expect(screen.getByRole('dialog', { name: 'Quick open' })).toBeInTheDocument();
    // when
    await userEvent.keyboard('spike{Escape}');
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  test('Ctrl+Shift+F leaves an open note finder as it is', async () => {
    // given
    fakeVault();
    useMaple.setState({ activeTabId: vaultTab.id });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.keyboard('{Control>}p{/Control}');
    await userEvent.keyboard('spike');
    // when
    await userEvent.keyboard('{Control>}{Shift>}f{/Shift}{/Control}');
    // then
    expect(within(screen.getByRole('dialog', { name: 'Quick open' })).getByRole('textbox')).toHaveValue('spike');
  });

  test('shows no Recent list before any note is opened', async () => {
    // given
    fakeVault();
    // when
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // then
    expect(await screen.findByText('Inbox.md')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Recent notes' })).not.toBeInTheDocument();
  });

  test('the button on a Recent row adds the note to the notes window without opening it', async () => {
    // given
    localStorage.setItem('maple.vault.recent', '["personal/Inbox.md"]');
    const popOut = vi.fn(() => Promise.resolve());
    fakeVault({ popOut });
    render(<VaultTab tab={vaultTab} />);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Open Inbox in personal in notes window' }));
    // then
    expect(popOut).toHaveBeenCalledWith('personal/Inbox.md');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  test('a trashed note leaves Recent', async () => {
    // given
    const { list } = fakeVault();
    const trash = vi.fn(() => {
      list.mockResolvedValue(listing([]));
      return Promise.resolve();
    });
    fakeVault({ trash, list });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    expect(screen.getByRole('region', { name: 'Recent notes' })).toBeInTheDocument();
    // when
    await userEvent.keyboard('{Delete}');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Move to trash' }));
    // then
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Recent notes' })).not.toBeInTheDocument();
    });
  });

  test('a moved note stays in Recent under its new folder', async () => {
    // given
    const { list } = fakeVault();
    const rename = vi.fn(() => {
      list.mockResolvedValue(listing([{ path: 'personal/Projects/Inbox.md', modifiedAt: '2026-10-23T12:00:00.000Z' }]));
      return Promise.resolve();
    });
    fakeVault({ rename, list });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    // when
    dragOnto('Inbox.md', row('Projects'));
    // then
    expect(await screen.findByRole('button', { name: 'Inbox in personal/Projects' })).toBeInTheDocument();
  });

  test('Open in notes window shows why when it fails', async () => {
    // given
    const popOut = vi.fn(() => Promise.reject(new Error('reading vault: no vault named Inbox.md')));
    fakeVault({ popOut });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Open in notes window' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('reading vault: no vault named Inbox.md');
  });

  test('Open in notes window asks main to add the note to the notes window', async () => {
    // given
    const popOut = vi.fn(() => Promise.resolve());
    fakeVault({ popOut });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Open in notes window' }));
    // then
    expect(popOut).toHaveBeenCalledWith('personal/Inbox.md');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test.each([
    { key: 'F2', notice: 'renaming note: save or discard your edits first' },
    { key: 'Delete', notice: 'trashing note: save or discard your edits first' },
  ])('$key on a note with unsaved edits shows why and changes nothing', async ({ key, notice }) => {
    // given
    const trash = vi.fn(() => Promise.resolve());
    fakeVault({ trash });
    useMaple.getState().setDraft('v1', 'vault:personal/Inbox.md', { text: '# Edited', disk: '# Inbox' });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    // when
    await userEvent.keyboard(`{${key}}`);
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(notice);
    expect(screen.queryByRole('textbox', { name: 'New name for personal/Inbox.md' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trash).not.toHaveBeenCalled();
  });

  test.each(['F2', 'Delete'])('%s with no note open does nothing', async (key) => {
    // given
    const trash = vi.fn(() => Promise.resolve());
    fakeVault({ trash });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Inbox.md');
    // when
    fireEvent.keyDown(screen.getByTestId('tree-slot'), { key });
    // then
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(trash).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('renaming to the same name closes the box without renaming', async () => {
    // given
    const rename = vi.fn(() => Promise.resolve());
    fakeVault({ rename });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    await userEvent.click(screen.getByRole('textbox', { name: 'New name for personal/Inbox.md' }));
    // when
    await userEvent.keyboard('{Enter}');
    // then
    expect(rename).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'New name for personal/Inbox.md' })).not.toBeInTheDocument();
  });

  test('shows why duplicating a note failed', async () => {
    // given
    const duplicate = vi.fn(() => Promise.reject(new Error('duplicating note: path is outside the vault')));
    fakeVault({ duplicate });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('duplicating note: path is outside the vault');
  });

  test.each(['+ Note', '+ Folder'])('%s closes an open rename box', async (button) => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: button }));
    // then
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.queryByRole('textbox', { name: 'New name for personal/Inbox.md' })).not.toBeInTheDocument();
  });

  test('dragging a note onto a folder moves it there and its open tab follows', async () => {
    // given
    const { list, read } = fakeVault();
    const rename = vi.fn(() => {
      list.mockResolvedValue(
        listing([
          { path: 'personal/Projects/Inbox.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
          { path: 'personal/Projects/Maple/Spike.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
        ]),
      );
      return Promise.resolve();
    });
    fakeVault({ rename, list, read });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Inbox.md'));
    // when
    dragOnto('Inbox.md', row('Projects'));
    // then
    expect(rename).toHaveBeenCalledWith('personal/Inbox.md', 'personal/Projects/Inbox.md');
    await waitFor(() => {
      expect(read).toHaveBeenCalledWith('personal/Projects/Inbox.md');
    });
    expect(screen.getByRole('tab', { name: 'Inbox.md' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => {
      const tree = row('Projects').parentElement;
      expect(Array.from(tree?.children ?? [], (li) => li.textContent)).toEqual([
        'personal',
        'Projects',
        'Maple',
        'Inbox.md↗',
        'techShared',
      ]);
    });
  });

  test('dropping a note on its own folder does nothing', async () => {
    // given
    const rename = vi.fn(() => Promise.resolve());
    fakeVault({ rename });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Inbox.md');
    // when
    dragOnto('Inbox.md', row('personal'));
    // then
    expect(rename).not.toHaveBeenCalled();
  });

  test('a note with unsaved edits cannot be dragged and says why', async () => {
    // given
    const rename = vi.fn(() => Promise.resolve());
    fakeVault({ rename });
    useMaple.getState().setDraft('v1', 'vault:personal/Inbox.md', { text: '# Edited', disk: '# Inbox' });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Inbox.md');
    // when
    const started = fireEvent.dragStart(row('Inbox.md'));
    fireEvent.dragOver(row('Projects'));
    fireEvent.drop(row('Projects'));
    // then
    expect(started).toBe(false);
    expect(await screen.findByRole('alert')).toHaveTextContent('moving note: save or discard your edits first');
    expect(rename).not.toHaveBeenCalled();
  });

  test('shows why a note cannot move to another vault and keeps it in place', async () => {
    // given
    const rename = vi.fn(() => Promise.reject(new Error('renaming note: notes cannot move between vaults')));
    const { read } = fakeVault({ rename });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    // when
    dragOnto('Inbox.md', row('tech'));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('renaming note: notes cannot move between vaults');
    expect(rename).toHaveBeenCalledWith('personal/Inbox.md', 'tech/Inbox.md');
    expect(screen.getByText('Inbox.md', { selector: 'li span' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Inbox.md' })).toHaveAttribute('aria-selected', 'true');
    expect(read).not.toHaveBeenCalledWith('tech/Inbox.md');
  });

  test('shows why moving a note failed', async () => {
    // given
    const rename = vi.fn(() => Promise.reject(new Error('renaming note: a note with that name already exists')));
    fakeVault({ rename });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Inbox.md');
    // when
    dragOnto('Inbox.md', row('Projects'));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('renaming note: a note with that name already exists');
  });

  test('a drag that ends without a drop is forgotten', async () => {
    // given
    const rename = vi.fn(() => Promise.resolve());
    fakeVault({ rename });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    const target = row('Projects');
    fireEvent.dragStart(row('Spike.md'));
    fireEvent.dragEnd(row('Spike.md'));
    // when
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    // then
    expect(rename).not.toHaveBeenCalled();
  });

  test('dragging a folder onto the top folder of its vault moves it and its open notes follow', async () => {
    // given
    const { list, read } = fakeVault();
    const renameFolder = vi.fn(() => {
      list.mockResolvedValue(
        listing([
          { path: 'personal/Inbox.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
          { path: 'personal/Maple/Spike.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
        ]),
      );
      return Promise.resolve();
    });
    fakeVault({ renameFolder, list, read });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    await userEvent.click(screen.getByText('Spike.md'));
    // when
    dragOnto('Maple', row('personal'));
    // then
    expect(renameFolder).toHaveBeenCalledWith('personal/Projects/Maple', 'personal/Maple');
    await waitFor(() => {
      expect(read).toHaveBeenCalledWith('personal/Maple/Spike.md');
    });
    expect(screen.getByRole('tab', { name: 'Spike.md' })).toHaveAttribute('aria-selected', 'true');
  });

  test('an empty folder made this run moves into another folder', async () => {
    // given
    const renameFolder = vi.fn(() => Promise.resolve());
    fakeVault({ renameFolder });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Projects');
    await userEvent.click(screen.getByRole('button', { name: '+ Folder' }));
    await userEvent.keyboard('Archive{Enter}');
    await screen.findByText('Archive');
    // when
    dragOnto('Archive', row('Projects'));
    // then
    expect(renameFolder).toHaveBeenCalledWith('personal/Archive', 'personal/Projects/Archive');
    await waitFor(() => {
      expect(screen.queryByText('Archive')).not.toBeInTheDocument();
    });
  });

  test('dropping a folder on its own parent does nothing', async () => {
    // given
    const renameFolder = vi.fn(() => Promise.resolve());
    fakeVault({ renameFolder });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    // when
    dragOnto('Maple', row('Projects'));
    // then
    expect(renameFolder).not.toHaveBeenCalled();
  });

  test('a folder holding a note with unsaved edits cannot be dragged and says why', async () => {
    // given
    const renameFolder = vi.fn(() => Promise.resolve());
    fakeVault({ renameFolder });
    useMaple
      .getState()
      .setDraft('v1', 'vault:personal/Projects/Maple/Spike.md', { text: '# Edited', disk: '## Findings' });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Projects');
    // when
    const started = fireEvent.dragStart(row('Projects'));
    // then
    expect(started).toBe(false);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'moving folder: save or discard the edits inside it first',
    );
    expect(renameFolder).not.toHaveBeenCalled();
  });

  test('moving the folder new items go in moves that target with it', async () => {
    // given
    const renameFolder = vi.fn(() => Promise.resolve());
    fakeVault({ renameFolder });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    // when
    dragOnto('Maple', row('personal'));
    // then
    expect(await screen.findByText('New items go in personal/Maple')).toBeInTheDocument();
  });

  test('a new note in edit mode stays in edit mode after its folder moves', async () => {
    // given
    const { list, read } = fakeVault();
    const renameFolder = vi.fn(() => {
      list.mockResolvedValue(
        listing([
          { path: 'personal/Inbox.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
          { path: 'personal/Maple/Idea.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
          { path: 'personal/Maple/Spike.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
        ]),
      );
      return Promise.resolve();
    });
    fakeVault({ renameFolder, list, read });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    await userEvent.click(screen.getByRole('button', { name: '+ Note' }));
    await userEvent.keyboard('Idea{Enter}');
    await screen.findByTestId('editor');
    // when
    dragOnto('Maple', row('personal'));
    // then
    expect(renameFolder).toHaveBeenCalledWith('personal/Projects/Maple', 'personal/Maple');
    await waitFor(() => {
      expect(read).toHaveBeenCalledWith('personal/Maple/Idea.md');
    });
    await waitFor(() => {
      expect(screen.getByTestId('editor')).toBeInTheDocument();
    });
    expect(screen.getByRole('tab', { name: 'Idea.md' })).toHaveAttribute('aria-selected', 'true');
  });

  test('an unsaved edit in a folder that only shares the name prefix does not block the drag', async () => {
    // given
    const renameFolder = vi.fn(() => Promise.resolve());
    fakeVault({ renameFolder });
    useMaple.getState().setDraft('v1', 'vault:personal/Projects2/Note.md', { text: '# Edited', disk: '# Note' });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Projects');
    // when
    const started = fireEvent.dragStart(row('Projects'));
    // then
    expect(started).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('shows why moving a folder failed', async () => {
    // given
    const renameFolder = vi.fn(() => Promise.reject(new Error('renaming folder: a folder cannot move inside itself')));
    fakeVault({ renameFolder });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    // when
    dragOnto('Projects', row('Maple'));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('renaming folder: a folder cannot move inside itself');
  });

  test('renaming a note tells the other tabs where it went', async () => {
    // given
    const { list } = fakeVault();
    const rename = vi.fn(() => {
      list.mockResolvedValue(listing([{ path: 'personal/Ideas.md', modifiedAt: '2026-10-23T12:00:00.000Z' }]));
      return Promise.resolve();
    });
    fakeVault({ rename, list });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    fireEvent.contextMenu(screen.getByText('Inbox.md', { selector: 'li span' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    await userEvent.clear(screen.getByRole('textbox', { name: 'New name for personal/Inbox.md' }));
    // when
    await userEvent.keyboard('Ideas{Enter}');
    // then
    await waitFor(() => {
      expect(useMaple.getState().vaultMoves).toEqual([{ from: 'personal/Inbox.md', to: 'personal/Ideas.md' }]);
    });
  });

  test('dragging a folder tells the other tabs where it went', async () => {
    // given
    const { list, read } = fakeVault();
    const renameFolder = vi.fn(() => {
      list.mockResolvedValue(
        listing([
          { path: 'personal/Inbox.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
          { path: 'personal/Maple/Spike.md', modifiedAt: '2026-10-23T12:00:00.000Z' },
        ]),
      );
      return Promise.resolve();
    });
    fakeVault({ renameFolder, list, read });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Projects'));
    await userEvent.click(screen.getByText('Maple'));
    await userEvent.click(screen.getByText('Spike.md'));
    // when
    dragOnto('Maple', row('personal'));
    // then
    await waitFor(() => {
      expect(useMaple.getState().vaultMoves).toEqual([{ from: 'personal/Projects/Maple', to: 'personal/Maple' }]);
    });
  });

  test('a note with unsaved edits in another tab cannot be dragged and says why', async () => {
    // given
    const rename = vi.fn(() => Promise.resolve());
    fakeVault({ rename });
    useMaple.getState().setDraft('c1', 'vault:personal/Inbox.md', { text: '# Edited', disk: '# Inbox' });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Inbox.md');
    // when
    const started = fireEvent.dragStart(row('Inbox.md'));
    fireEvent.dragOver(row('Projects'));
    fireEvent.drop(row('Projects'));
    // then
    expect(started).toBe(false);
    expect(await screen.findByRole('alert')).toHaveTextContent('moving note: save or discard your edits first');
    expect(rename).not.toHaveBeenCalled();
  });

  test('a folder holding a note with unsaved edits in another tab cannot be dragged and says why', async () => {
    // given
    const renameFolder = vi.fn(() => Promise.resolve());
    fakeVault({ renameFolder });
    useMaple
      .getState()
      .setDraft('c1', 'vault:personal/Projects/Maple/Spike.md', { text: '# Edited', disk: '## Findings' });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await screen.findByText('Projects');
    // when
    const started = fireEvent.dragStart(row('Projects'));
    // then
    expect(started).toBe(false);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'moving folder: save or discard the edits inside it first',
    );
    expect(renameFolder).not.toHaveBeenCalled();
  });

  test('Rename and Move to trash are disabled while another tab has unsaved edits to the note', async () => {
    // given
    fakeVault();
    useMaple.getState().setDraft('c1', 'vault:personal/Inbox.md', { text: '# Edited', disk: '# Inbox' });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    // when
    fireEvent.contextMenu(await screen.findByText('Inbox.md'));
    // then
    for (const name of [/Rename/, /Move to trash/]) {
      const item = screen.getByRole('menuitem', { name });
      expect(item).toBeDisabled();
      expect(within(item).getByText('Save or discard your edits first')).toBeInTheDocument();
    }
  });

  test.each([
    { key: 'F2', notice: 'renaming note: save or discard your edits first' },
    { key: 'Delete', notice: 'trashing note: save or discard your edits first' },
  ])('$key on a note with unsaved edits in another tab shows why and changes nothing', async ({ key, notice }) => {
    // given
    const trash = vi.fn(() => Promise.resolve());
    fakeVault({ trash });
    useMaple.getState().setDraft('c1', 'vault:personal/Inbox.md', { text: '# Edited', disk: '# Inbox' });
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    // when
    await userEvent.keyboard(`{${key}}`);
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(notice);
    expect(screen.queryByRole('textbox', { name: 'New name for personal/Inbox.md' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trash).not.toHaveBeenCalled();
  });

  test('an open note follows a move made in another Vault tab', async () => {
    // given
    fakeVault();
    render(<VaultTab tab={vaultTab} />);
    await openVault();
    await userEvent.click(await screen.findByText('Inbox.md'));
    // when
    act(() => {
      useMaple.getState().moveVault('personal/Inbox.md', 'personal/Ideas.md');
    });
    // then
    expect(await screen.findByRole('tab', { name: 'Ideas.md' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: 'Inbox.md' })).not.toBeInTheDocument();
  });
});
