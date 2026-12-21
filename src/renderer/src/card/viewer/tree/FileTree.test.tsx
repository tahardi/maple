import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { buildTree } from './buildTree';
import { FileTree } from './FileTree';
import type { FolderBadge } from './folderBadge';
import styles from './FileTree.module.css';

const paths = ['README.md', 'src/a.ts', 'src/b.ts', 'src/c.ts'];
const changes = [
  { path: 'src/a.ts', status: 'A' as const, oldPath: null, stamp: '1:1' },
  { path: 'src/b.ts', status: 'M' as const, oldPath: null, stamp: '1:1' },
  { path: 'src/gone.ts', status: 'D' as const, oldPath: null, stamp: null },
];

function Harness({
  onSelect,
  onPin,
  viewed = new Set(),
  onToggleViewed = vi.fn(),
  commented,
}: {
  onSelect: (path: string) => void;
  onPin?: (path: string) => void;
  viewed?: ReadonlySet<string>;
  onToggleViewed?: (path: string) => void;
  commented?: ReadonlySet<string>;
}) {
  const [changedOnly, setChangedOnly] = useState(false);
  return (
    <FileTree
      nodes={buildTree(paths, changes, changedOnly)}
      selected={null}
      onSelect={onSelect}
      onPin={onPin}
      changedOnly={changedOnly}
      onToggle={setChangedOnly}
      changedCount={changes.length}
      viewed={viewed}
      onToggleViewed={onToggleViewed}
      commented={commented}
    />
  );
}

describe('FileTree', () => {
  const shared: FolderBadge = { label: 'Shared', tone: 'warning' };
  const noRecall: FolderBadge = { label: 'No recall', tone: 'neutral' };

  test.each<{ name: string; badged: string; badges: readonly FolderBadge[]; row: string; text: string }>([
    {
      name: 'shows the badge given for a folder after its name',
      badged: 'src',
      badges: [shared],
      row: 'src',
      text: 'srcShared',
    },
    { name: 'shows no badge on a folder without one', badged: 'docs', badges: [shared], row: 'src', text: 'src' },
    {
      name: 'shows no badge on a file even when one is given for it',
      badged: 'README.md',
      badges: [shared],
      row: 'README.md',
      text: 'README.md',
    },
    {
      name: 'shows every badge given for a folder in order',
      badged: 'src',
      badges: [shared, noRecall],
      row: 'src',
      text: 'srcSharedNo recall',
    },
  ])('$name', ({ badged, badges: given, row, text }) => {
    // given
    const badges = new Map([[badged, given]]);
    // when
    render(<FileTree nodes={buildTree(paths, [], false)} selected={null} onSelect={vi.fn()} folderBadges={badges} />);
    // then
    expect(screen.getByText(row).closest('li')?.textContent).toBe(text);
  });

  test('draws each folder badge in its tone', () => {
    // given
    const badges = new Map([['src', [shared, noRecall]]]);
    // when
    render(<FileTree nodes={buildTree(paths, [], false)} selected={null} onSelect={vi.fn()} folderBadges={badges} />);
    // then
    expect(screen.getByText('Shared')).toHaveAttribute('data-tone', 'warning');
    expect(screen.getByText('No recall')).toHaveAttribute('data-tone', 'neutral');
  });

  test('toggle switches between all files and changed files', async () => {
    // given
    render(<Harness onSelect={vi.fn()} />);
    expect(screen.getByText('README.md')).toBeInTheDocument();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Changed (3)' }));
    // then
    expect(screen.queryByText('README.md')).not.toBeInTheDocument();
    expect(screen.queryByText('c.ts')).not.toBeInTheDocument();
    expect(screen.getByText('gone.ts')).toBeInTheDocument();
  });

  test('clicking a file selects its path', async () => {
    // given
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    // when
    await userEvent.click(screen.getByText('b.ts'));
    // then
    expect(onSelect).toHaveBeenCalledWith('src/b.ts');
  });

  test('double-clicking a file pins its path', async () => {
    // given
    const onPin = vi.fn();
    render(<Harness onSelect={vi.fn()} onPin={onPin} />);
    // when
    await userEvent.dblClick(screen.getByText('b.ts'));
    // then
    expect(onPin).toHaveBeenCalledWith('src/b.ts');
  });

  test.each([
    { name: 'a folder', target: () => screen.getByText('src') },
    { name: 'a Viewed checkbox', target: () => screen.getByRole('checkbox', { name: 'Viewed src/b.ts' }) },
  ])('double-clicking $name pins nothing', async ({ target }) => {
    // given
    const onPin = vi.fn();
    render(<Harness onSelect={vi.fn()} onPin={onPin} />);
    // when
    await userEvent.dblClick(target());
    // then
    expect(onPin).not.toHaveBeenCalled();
  });

  test('groups All files and Changed as one control', () => {
    // given
    // when
    render(<Harness onSelect={vi.fn()} />);
    // then
    const group = within(screen.getByRole('group', { name: 'Files shown' }));
    expect(group.getByRole('button', { name: 'All files' })).toBeInTheDocument();
    expect(group.getByRole('button', { name: 'Changed (3)' })).toBeInTheDocument();
  });

  test('toggle returns to all files and marks the pressed button', async () => {
    // given
    render(<Harness onSelect={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Changed (3)' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'All files' }));
    // then
    expect(screen.getByText('README.md')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All files' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Changed (3)' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('clicking a folder collapses it without selecting anything', async () => {
    // given
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    expect(screen.getByText('src').parentElement).toHaveAttribute('aria-expanded', 'true');
    // when
    await userEvent.click(screen.getByText('src'));
    // then
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByText('a.ts')).not.toBeInTheDocument();
    expect(screen.getByText('README.md')).toBeInTheDocument();
    expect(screen.getByText('src').parentElement).toHaveAttribute('aria-expanded', 'false');
  });

  test('clicking a collapsed folder expands it again', async () => {
    // given
    render(<Harness onSelect={vi.fn()} />);
    await userEvent.click(screen.getByText('src'));
    // when
    await userEvent.click(screen.getByText('src'));
    // then
    expect(screen.getByText('a.ts')).toBeInTheDocument();
    expect(screen.getByText('src').parentElement).toHaveAttribute('aria-expanded', 'true');
  });

  test('a collapsed folder stays collapsed across the changed toggle', async () => {
    // given
    render(<Harness onSelect={vi.fn()} />);
    await userEvent.click(screen.getByText('src'));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Changed (3)' }));
    // then
    expect(screen.getByText('src')).toBeInTheDocument();
    expect(screen.queryByText('gone.ts')).not.toBeInTheDocument();
  });

  test('with folders closed by default shows only the top level until a folder is opened', async () => {
    // given
    render(
      <FileTree
        nodes={buildTree(['README.md', 'src/lib/a.ts'], [], false)}
        selected={null}
        onSelect={vi.fn()}
        changedOnly={false}
        onToggle={vi.fn()}
        changedCount={0}
        collapsedByDefault
      />,
    );
    expect(screen.getByText('src').parentElement).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('lib')).not.toBeInTheDocument();
    // when
    await userEvent.click(screen.getByText('src'));
    // then
    expect(screen.getByText('lib').parentElement).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('a.ts')).not.toBeInTheDocument();
    expect(screen.getByText('README.md')).toBeInTheDocument();
  });

  test('shows a badge for each changed file only', () => {
    // given
    render(<Harness onSelect={vi.fn()} />);
    // when
    const badges = ['A', 'M', 'D'].map((s) => screen.getAllByText(s).length);
    // then
    expect(badges).toEqual([1, 1, 1]);
    expect(screen.getByText('c.ts').parentElement).toHaveTextContent(/^c\.ts$/);
  });

  test('marks only the files with review comments', () => {
    // given
    const commented = new Set(['src/b.ts', 'README.md']);
    // when
    render(<Harness onSelect={vi.fn()} commented={commented} />);
    // then
    const marks = screen.getAllByRole('img', { name: /^Has review comments$/ });
    expect(marks.map((mark) => mark.closest('li')?.textContent)).toEqual([
      expect.stringMatching(/^b\.ts/),
      expect.stringMatching(/^README\.md/),
    ]);
  });

  test('changed files have a Viewed checkbox that does not open the file', async () => {
    // given
    const onSelect = vi.fn();
    const onToggleViewed = vi.fn();
    render(<Harness onSelect={onSelect} viewed={new Set(['src/a.ts'])} onToggleViewed={onToggleViewed} />);
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'Viewed src/b.ts' }));
    // then
    expect(onToggleViewed).toHaveBeenCalledWith('src/b.ts');
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'Viewed src/a.ts' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Viewed src/b.ts' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Viewed src/gone.ts' })).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  test('rows have no Viewed checkbox without a toggle handler', () => {
    // given
    const nodes = buildTree(paths, changes, false);
    // when
    render(
      <FileTree
        nodes={nodes}
        selected={null}
        onSelect={vi.fn()}
        changedOnly={false}
        onToggle={vi.fn()}
        changedCount={changes.length}
      />,
    );
    // then
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  test('shows the name box as the first row of its folder and opens the folder', () => {
    // given
    const nodes = buildTree(['README.md', 'src/lib/a.ts', 'src/b.ts'], [], false);
    // when
    render(
      <FileTree
        nodes={nodes}
        selected={null}
        onSelect={vi.fn()}
        nameBox={{ folder: 'src/lib', box: <input aria-label="New note name" /> }}
        collapsedByDefault
      />,
    );
    // then
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toEqual(['src', 'lib', '', 'a.ts', 'b.ts', 'README.md']);
    expect(screen.getByRole('textbox', { name: 'New note name' }).closest('li')).toBe(
      screen.getAllByRole('listitem')[2],
    );
  });

  test('clicking a folder reports it as the selected folder', async () => {
    // given
    const onSelectFolder = vi.fn();
    render(
      <FileTree
        nodes={buildTree(paths, [], false)}
        selected={null}
        onSelect={vi.fn()}
        onSelectFolder={onSelectFolder}
      />,
    );
    // when
    await userEvent.click(screen.getByText('src'));
    // then
    expect(onSelectFolder).toHaveBeenCalledWith('src');
  });

  test('right-clicking a file reports its path and the pointer position', () => {
    // given
    const onFileMenu = vi.fn();
    render(<FileTree nodes={buildTree(paths, [], false)} selected={null} onSelect={vi.fn()} onFileMenu={onFileMenu} />);
    // when
    const opened = fireEvent.contextMenu(screen.getByText('b.ts'), { clientX: 30, clientY: 50 });
    // then
    expect(onFileMenu).toHaveBeenCalledWith('src/b.ts', 30, 50);
    expect(opened).toBe(false);
  });

  test('right-clicking a folder reports nothing and keeps the default menu', () => {
    // given
    const onFileMenu = vi.fn();
    render(<FileTree nodes={buildTree(paths, [], false)} selected={null} onSelect={vi.fn()} onFileMenu={onFileMenu} />);
    // when
    const opened = fireEvent.contextMenu(screen.getByText('src'), { clientX: 30, clientY: 50 });
    // then
    expect(onFileMenu).not.toHaveBeenCalled();
    expect(opened).toBe(true);
  });

  test('shows the name box as the first row of the vault root', () => {
    // given
    const nodes = buildTree(['README.md', 'src/b.ts'], [], false);
    // when
    render(
      <FileTree
        nodes={nodes}
        selected={null}
        onSelect={vi.fn()}
        nameBox={{ folder: '', box: <input aria-label="New note name" /> }}
        collapsedByDefault
      />,
    );
    // then
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['', 'src', 'README.md']);
    expect(screen.getByRole('textbox', { name: 'New note name' }).closest('li')).toBe(rows[0]);
  });

  test('marks only the target folder as current', () => {
    // given
    const nodes = buildTree(['README.md', 'src/lib/a.ts', 'src/b.ts'], [], false);
    // when
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} targetFolder="src/lib" />);
    // then
    const current = screen.getAllByRole('listitem').filter((row) => row.getAttribute('aria-current') === 'location');
    expect(current.map((row) => row.textContent)).toEqual(['lib']);
  });

  test('shows the rename box in place of the file row', () => {
    // given
    const nodes = buildTree(['README.md', 'src/b.ts'], [], false);
    // when
    render(
      <FileTree
        nodes={nodes}
        selected={null}
        onSelect={vi.fn()}
        renaming={{ path: 'src/b.ts', box: <input aria-label="New name" /> }}
      />,
    );
    // then
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['src', '', 'README.md']);
    expect(screen.getByRole('textbox', { name: 'New name' }).closest('li')).toBe(rows[1]);
    expect(screen.queryByText('b.ts')).not.toBeInTheDocument();
  });

  test('rows are draggable only when drag handlers are given', () => {
    // given
    const nodes = buildTree(['Inbox.md', 'Projects/Plan.md'], [], false);
    const drag = { start: vi.fn(() => true), end: vi.fn(), drop: vi.fn() };
    // when
    const { rerender } = render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} drag={drag} />);
    const withDrag = screen.getAllByRole('listitem').map((row) => [row.textContent, row.getAttribute('draggable')]);
    rerender(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} />);
    const withoutDrag = screen.getAllByRole('listitem').map((row) => row.getAttribute('draggable'));
    // then
    expect(withDrag).toEqual([
      ['Projects', 'true'],
      ['Plan.md', 'true'],
      ['Inbox.md', 'true'],
    ]);
    expect(withoutDrag).not.toContain('true');
  });

  test('folder rows are draggable and report that they are a folder', () => {
    // given
    const nodes = buildTree(['Inbox.md', 'Projects/Plan.md'], [], false);
    const drag = { start: vi.fn(() => true), end: vi.fn(), drop: vi.fn() };
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} drag={drag} />);
    const folder = screen.getByText('Projects').closest('li');
    if (folder === null) {
      throw new Error('finding folder row');
    }
    // when
    fireEvent.dragStart(folder);
    fireEvent.dragStart(screen.getByText('Inbox.md'));
    // then
    expect(folder).toHaveAttribute('draggable', 'true');
    expect(drag.start).toHaveBeenNthCalledWith(1, 'Projects', true);
    expect(drag.start).toHaveBeenNthCalledWith(2, 'Inbox.md', false);
  });

  test('dragging a file onto a folder reports the folder path', () => {
    // given
    const nodes = buildTree(['Inbox.md', 'Projects/Plan.md'], [], false);
    const drag = { start: vi.fn(() => true), end: vi.fn(), drop: vi.fn() };
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} drag={drag} />);
    const folder = screen.getByText('Projects').closest('li');
    if (folder === null) {
      throw new Error('finding folder row');
    }
    // when
    fireEvent.dragStart(screen.getByText('Inbox.md'));
    fireEvent.dragOver(folder);
    fireEvent.drop(folder);
    // then
    expect(drag.start).toHaveBeenCalledWith('Inbox.md', false);
    expect(drag.drop).toHaveBeenCalledWith('Projects');
  });

  test('a folder under a drag is highlighted until the drag leaves', () => {
    // given
    const nodes = buildTree(['Inbox.md', 'Projects/Plan.md'], [], false);
    const drag = { start: vi.fn(() => true), end: vi.fn(), drop: vi.fn() };
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} drag={drag} />);
    const folder = screen.getByText('Projects').closest('li');
    if (folder === null) {
      throw new Error('finding folder row');
    }
    fireEvent.dragStart(screen.getByText('Inbox.md'));
    // when
    fireEvent.dragOver(folder);
    const over = folder.classList.contains(styles.target);
    fireEvent.dragLeave(folder);
    // then
    expect(over).toBe(true);
    expect(folder).not.toHaveClass(styles.target);
  });

  test('a drag the handler refuses does not start', () => {
    // given
    const nodes = buildTree(['Inbox.md'], [], false);
    const drag = { start: vi.fn(() => false), end: vi.fn(), drop: vi.fn() };
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} drag={drag} />);
    // when
    const started = fireEvent.dragStart(screen.getByText('Inbox.md'));
    // then
    expect(drag.start).toHaveBeenCalledWith('Inbox.md', false);
    expect(started).toBe(false);
  });

  test('dropping on a file row reports nothing', () => {
    // given
    const nodes = buildTree(['Inbox.md', 'Ideas.md'], [], false);
    const drag = { start: vi.fn(() => true), end: vi.fn(), drop: vi.fn() };
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} drag={drag} />);
    // when
    fireEvent.dragStart(screen.getByText('Inbox.md'));
    fireEvent.dragOver(screen.getByText('Ideas.md'));
    fireEvent.drop(screen.getByText('Ideas.md'));
    // then
    expect(drag.drop).not.toHaveBeenCalled();
  });

  test('a folder stays plain under a drag that did not start in the tree', () => {
    // given
    const nodes = buildTree(['Inbox.md', 'Projects/Plan.md'], [], false);
    const drag = { start: vi.fn(() => true), end: vi.fn(), drop: vi.fn() };
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} drag={drag} />);
    const folder = screen.getByText('Projects').closest('li');
    if (folder === null) {
      throw new Error('finding folder row');
    }
    // when
    const accepted = fireEvent.dragOver(folder);
    fireEvent.drop(folder);
    // then
    expect(accepted).toBe(true);
    expect(folder).not.toHaveClass(styles.target);
    expect(drag.drop).not.toHaveBeenCalled();
  });

  test('ending a drag reports it', () => {
    // given
    const nodes = buildTree(['Inbox.md'], [], false);
    const drag = { start: vi.fn(() => true), end: vi.fn(), drop: vi.fn() };
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} drag={drag} />);
    fireEvent.dragStart(screen.getByText('Inbox.md'));
    // when
    fireEvent.dragEnd(screen.getByText('Inbox.md'));
    // then
    expect(drag.end).toHaveBeenCalled();
  });

  test.each([
    {
      name: 'a refused drag',
      start: () => false,
      after: () => undefined,
    },
    {
      name: 'an ended drag',
      start: () => true,
      after: () => {
        fireEvent.dragEnd(screen.getByText('Inbox.md'));
      },
    },
  ])('a folder ignores $name', ({ start, after }) => {
    // given
    const nodes = buildTree(['Inbox.md', 'Projects/Plan.md'], [], false);
    const drag = { start: vi.fn(start), end: vi.fn(), drop: vi.fn() };
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} drag={drag} />);
    const folder = screen.getByText('Projects').closest('li');
    if (folder === null) {
      throw new Error('finding folder row');
    }
    fireEvent.dragStart(screen.getByText('Inbox.md'));
    after();
    // when
    fireEvent.dragOver(folder);
    fireEvent.drop(folder);
    // then
    expect(folder).not.toHaveClass(styles.target);
    expect(drag.drop).not.toHaveBeenCalled();
  });

  test.each([
    { roomy: false, indent: '20px' },
    { roomy: true, indent: '24px' },
  ])('indents nested rows by the roomy setting $roomy', ({ roomy, indent }) => {
    // given
    const nodes = buildTree(['src/a.ts'], [], false);
    const nameBox = { folder: 'src', box: <input aria-label="New note name" /> };
    // when
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} nameBox={nameBox} roomy={roomy} />);
    // then
    expect(screen.getByText('a.ts').closest('li')).toHaveStyle({ paddingLeft: indent });
    expect(screen.getByLabelText('New note name').closest('li')).toHaveStyle({ paddingLeft: indent });
  });

  test.each([
    { roomy: true, marked: true },
    { roomy: false, marked: false },
  ])('marks a roomy tree and each row depth when roomy is $roomy', ({ roomy, marked }) => {
    // given
    const nodes = buildTree(['src/a.ts'], [], false);
    // when
    const { container } = render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} roomy={roomy} />);
    // then
    expect(container.firstElementChild?.hasAttribute('data-roomy')).toBe(marked);
    expect(screen.getByText('src').closest('li')).toHaveAttribute('data-depth', '0');
    expect(screen.getByText('a.ts').closest('li')).toHaveAttribute('data-depth', '1');
  });

  test('draws the file extra on file rows only, and not on the row being renamed', () => {
    // given
    const nodes = buildTree(['src/a.ts', 'src/b.ts'], [], false);
    const renaming = { path: 'src/b.ts', box: <input aria-label="New name" /> };
    const fileExtra = (path: string, name: string) => <i data-testid="extra">{`${path} ${name}`}</i>;
    // when
    render(<FileTree nodes={nodes} selected={null} onSelect={vi.fn()} renaming={renaming} fileExtra={fileExtra} />);
    // then
    expect(screen.getAllByTestId('extra').map((extra) => extra.textContent)).toEqual(['src/a.ts a.ts']);
  });
});
