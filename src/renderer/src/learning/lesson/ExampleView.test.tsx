import { render, screen } from '@testing-library/react';
import { ExampleView } from './ExampleView';

describe('ExampleView', () => {
  test('highlights mark in the attack line', () => {
    // given
    const example = {
      lang: 'bash',
      normal: 'git checkout main',
      attack: 'git checkout x; rm -rf ~',
      mark: '; rm -rf ~',
    };
    // when
    render(<ExampleView example={example} />);
    // then
    expect(screen.getByText('git checkout main')).toBeInTheDocument();
    expect(screen.getByText('; rm -rf ~', { selector: 'mark' })).toBeInTheDocument();
    expect(screen.getByText('git checkout x', { exact: false, selector: 'span' })).toHaveTextContent(
      'git checkout x; rm -rf ~',
    );
  });

  test('shows the example with Markdown and HTML as plain text', () => {
    // given
    const text = '**bold** <b>b</b> <img src=x onerror=alert(1)><script>alert(1)</script>';
    const example = { lang: 'html', normal: text, attack: `x ${text}`, mark: text };
    // when
    const { container } = render(<ExampleView example={example} />);
    // then
    expect(screen.getByText(text, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(text, { selector: 'mark' })).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
  });
});
