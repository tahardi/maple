import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { LineComment } from './LineComment';

describe('LineComment', () => {
  const sha = 'a'.repeat(40);

  test('posts the text and closes on success', async () => {
    // given
    const comment = vi.fn(() => Promise.resolve());
    fakeMaple({ pr: { comment } });
    const onDone = vi.fn();
    render(<LineComment tabId="t1" path="src/a.ts" startLine={null} line={3} headSha={sha} onDone={onDone} />);
    // when
    await userEvent.type(screen.getByRole('textbox'), 'why?');
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    // then
    expect(screen.getByRole('heading', { name: 'Comment on src/a.ts:3' })).toBeInTheDocument();
    expect(comment).toHaveBeenCalledWith('t1', 'src/a.ts', null, 3, 'why?', sha);
    expect(onDone).toHaveBeenCalled();
  });

  test('previews the comment and posts it from Preview', async () => {
    // given
    const comment = vi.fn(() => Promise.resolve());
    fakeMaple({ pr: { comment } });
    render(<LineComment tabId="t1" path="src/a.ts" startLine={null} line={3} headSha={sha} onDone={vi.fn()} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Comment' }), '**why?**');
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Preview' }));
    // then
    expect(screen.getByText('why?').tagName).toBe('STRONG');
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(comment).toHaveBeenCalledWith('t1', 'src/a.ts', null, 3, '**why?**', sha);
  });

  test('posts on a range of lines', async () => {
    // given
    const comment = vi.fn(() => Promise.resolve());
    fakeMaple({ pr: { comment } });
    render(<LineComment tabId="t1" path="src/a.ts" startLine={1} line={3} headSha={sha} onDone={vi.fn()} />);
    // when
    await userEvent.type(screen.getByRole('textbox'), 'why?');
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    // then
    expect(screen.getByRole('heading', { name: 'Comment on src/a.ts:1-3' })).toBeInTheDocument();
    expect(comment).toHaveBeenCalledWith('t1', 'src/a.ts', 1, 3, 'why?', sha);
  });

  test('shows the error and keeps the text when posting fails', async () => {
    // given
    const comment = vi.fn(() =>
      Promise.reject(
        new Error(
          "Error invoking remote method 'pr:comment': Error: commenting on line: line must be part of the diff",
        ),
      ),
    );
    fakeMaple({ pr: { comment } });
    const onDone = vi.fn();
    render(<LineComment tabId="t1" path="src/a.ts" startLine={null} line={3} headSha={sha} onDone={onDone} />);
    // when
    await userEvent.type(screen.getByRole('textbox'), 'why?');
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('commenting on line: line must be part of the diff');
    expect(screen.getByRole('textbox')).toHaveValue('why?');
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();
    expect(onDone).not.toHaveBeenCalled();
  });

  test('shows the error on Preview and keeps the draft', async () => {
    // given
    const comment = vi.fn(() => Promise.reject(new Error('commenting on line: line must be part of the diff')));
    fakeMaple({ pr: { comment } });
    render(<LineComment tabId="t1" path="src/a.ts" startLine={null} line={3} headSha={sha} onDone={vi.fn()} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Comment' }), 'why?');
    await userEvent.click(screen.getByRole('tab', { name: 'Preview' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('commenting on line: line must be part of the diff');
    await userEvent.click(screen.getByRole('tab', { name: 'Write' }));
    expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveValue('why?');
  });

  test('puts Cancel before Post', () => {
    // given
    fakeMaple();
    // when
    render(<LineComment tabId="t1" path="src/a.ts" startLine={null} line={3} headSha={sha} onDone={vi.fn()} />);
    // then
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancel', 'Post']);
  });

  test('Cancel closes without posting', async () => {
    // given
    const comment = vi.fn(() => Promise.resolve());
    fakeMaple({ pr: { comment } });
    const onDone = vi.fn();
    render(<LineComment tabId="t1" path="src/a.ts" startLine={null} line={3} headSha={sha} onDone={onDone} />);
    // when
    await userEvent.type(screen.getByRole('textbox'), 'why?');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // then
    expect(comment).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalled();
  });

  test.each([
    { name: 'empty', text: '' },
    { name: 'blank', text: '   ' },
  ])('disables Post while the text is $name', async ({ text }) => {
    // given
    fakeMaple();
    render(<LineComment tabId="t1" path="src/a.ts" startLine={null} line={3} headSha={sha} onDone={vi.fn()} />);
    // when
    if (text !== '') {
      await userEvent.type(screen.getByRole('textbox'), text);
    }
    // then
    const button = screen.getByRole('button', { name: 'Post' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Write a comment first');
    expect(screen.getByText('Write a comment first')).toBeVisible();
  });

  test('disables Post while a post is in flight', async () => {
    // given
    fakeMaple({ pr: { comment: vi.fn(() => new Promise<void>(() => undefined)) } });
    render(<LineComment tabId="t1" path="src/a.ts" startLine={null} line={3} headSha={sha} onDone={vi.fn()} />);
    // when
    await userEvent.type(screen.getByRole('textbox'), 'why?');
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    // then
    expect(screen.getByRole('button', { name: 'Posting…' })).toBeDisabled();
  });
});
