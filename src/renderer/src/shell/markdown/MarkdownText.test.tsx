import { act, fireEvent, render, screen } from '@testing-library/react';
import { MarkdownText } from './MarkdownText';
import { highlightCode } from './highlightCode';

vi.mock('./highlightCode', () => ({
  highlightCode: vi.fn(() => Promise.resolve('<span class="mtk6">const</span> a = 1')),
}));

describe('MarkdownText', () => {
  beforeEach(() => {
    vi.mocked(highlightCode).mockClear();
  });

  test.each([
    { name: 'a bullet list', text: '- one\n- two', role: 'listitem', count: 2 },
    { name: 'a heading', text: '## Steps', role: 'heading', count: 1 },
    { name: 'a link', text: '[spec](https://example.com/spec)', role: 'link', count: 1 },
  ])('renders $name', ({ text, role, count }) => {
    // given
    render(<MarkdownText text={text} />);
    // then
    expect(screen.getAllByRole(role)).toHaveLength(count);
  });

  test.each([
    { name: 'inline code', text: 'run `make pre-pr`', content: 'make pre-pr', tag: 'CODE' },
    { name: 'bold', text: '**Goal:** ship', content: 'Goal:', tag: 'STRONG' },
    { name: 'strikethrough', text: '~~DIG-40~~ done', content: 'DIG-40', tag: 'DEL' },
  ])('renders $name as $tag', ({ text, content, tag }) => {
    // given
    render(<MarkdownText text={text} />);
    // then
    expect(screen.getByText(content).tagName).toBe(tag);
  });

  test('opens links in a new window', () => {
    // given
    render(<MarkdownText text="[spec](https://example.com/spec)" />);
    // then
    const link = screen.getByRole('link', { name: 'spec' });
    expect(link).toHaveAttribute('href', 'https://example.com/spec');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
  });

  test('renders an allowed link as a link', () => {
    // given
    const text = '[OWASP](https://owasp.org/x)';
    // when
    render(<MarkdownText text={text} linkHosts={['owasp.org']} />);
    // then
    const link = screen.getByRole('link', { name: 'OWASP' });
    expect(link).toHaveAttribute('href', 'https://owasp.org/x');
    expect(link).toHaveAttribute('target', '_blank');
  });

  test('renders a link to any other host as text with its address', () => {
    // given
    const text = '[click](https://evil.example/x)';
    // when
    const { container } = render(<MarkdownText text={text} linkHosts={['owasp.org']} />);
    // then
    expect(container.querySelector('a')).toBeNull();
    expect(container).toHaveTextContent('click');
    expect(container).toHaveTextContent('https://evil.example/x');
  });

  test('shows a bare address to any other host once', () => {
    // given
    const text = 'see https://evil.example/x now';
    // when
    const { container } = render(<MarkdownText text={text} linkHosts={['owasp.org']} />);
    // then
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent.split('https://evil.example/x')).toHaveLength(2);
  });

  test('leaves links alone when no hosts are given', () => {
    // given
    const text = '[click](https://evil.example/x)';
    // when
    render(<MarkdownText text={text} />);
    // then
    expect(screen.getByRole('link', { name: 'click' })).toHaveAttribute('href', 'https://evil.example/x');
  });

  test('does not render raw HTML', () => {
    // given
    const { container } = render(<MarkdownText text={'before\n\n<img src=x onerror=alert(1)>\n\nafter'} />);
    // then
    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('before');
    expect(container).toHaveTextContent('after');
  });

  test('highlights a fenced block that names its language', async () => {
    // given
    const text = '```ts\nconst a = 1\n```';
    // when
    const { container } = render(<MarkdownText text={text} />);
    // then
    await vi.waitFor(() => {
      expect(highlightCode).toHaveBeenCalledWith('const a = 1', 'ts');
    });
    await vi.waitFor(() => expect(container.querySelector('.mtk6')).toHaveTextContent('const'));
  });

  test('leaves a fenced block without a language plain', () => {
    // given
    const text = '```\nconst a = 1\n```';
    // when
    render(<MarkdownText text={text} />);
    // then
    expect(highlightCode).not.toHaveBeenCalled();
    expect(screen.getByText('const a = 1')).toBeInTheDocument();
  });

  test.each([
    { name: 'with a language', text: '```bash\nmake try\n```' },
    { name: 'without a language', text: '```\nmake try\n```' },
  ])('puts a Copy button on a fenced block $name', ({ text }) => {
    // given
    render(<MarkdownText text={text} />);
    // then
    expect(screen.getAllByRole('button', { name: 'Copy code' })).toHaveLength(1);
  });

  test.each([
    { name: 'with a language', text: '```bash\nmake try\nmake pre-pr\n```' },
    { name: 'without a language', text: '```\nmake try\nmake pre-pr\n```' },
  ])('copies the source of a fenced block $name', async ({ text }) => {
    // given
    const writeText = vi.fn<(copied: string) => Promise<void>>(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<MarkdownText text={text} />);
    await act(() => Promise.resolve());
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    // then
    expect(writeText).toHaveBeenCalledWith('make try\nmake pre-pr');
  });

  test('puts no Copy button on inline code', () => {
    // given
    render(<MarkdownText text="run `make try`" />);
    // then
    expect(screen.queryByRole('button', { name: 'Copy code' })).not.toBeInTheDocument();
  });
});
