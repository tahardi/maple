import { render, screen } from '@testing-library/react';
import { AttackStory } from './AttackStory';
import css from './AttackStory.module.css?raw';

const zoned = [
  { actor: 'a stranger', step: 'Names a branch with a shell command in it.', zone: 'desktop' },
  { actor: 'CI', step: 'Runs the build.', zone: 'GitHub' },
  { actor: 'CI', step: 'Pastes the name into a command.', zone: 'GitHub' },
];

const plain = [
  { actor: 'a stranger', step: 'Opens a pull request.' },
  { actor: 'the app', step: 'Runs a shell command.' },
  { actor: 'the shell', step: 'Reads the token.' },
];

function step(text: string): HTMLElement {
  const item = screen.getByText(text).closest('li');
  if (item === null) {
    throw new Error(`finding step: ${text}`);
  }
  return item;
}

describe('AttackStory', () => {
  test('numbers each step', () => {
    // given
    // when
    render(<AttackStory steps={plain} />);
    // then
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '1Opens a pull request.',
      '2Runs a shell command.',
      '3Reads the token.',
    ]);
  });

  test('shows a place heading only where the zone changes', () => {
    // given
    // when
    render(<AttackStory steps={zoned} />);
    // then
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'desktop',
      '1Names a branch with a shell command in it.',
      'GitHub',
      '2Runs the build.',
      '3Pastes the name into a command.',
    ]);
  });

  test('shows no headings when no step has a zone', () => {
    // given
    // when
    render(<AttackStory steps={plain} />);
    // then
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByText('desktop')).not.toBeInTheDocument();
  });

  test('marks where the fix stops it and greys the later steps', () => {
    // given
    // when
    render(<AttackStory steps={plain} fixStopsAfter={2} />);
    // then
    const note = screen.getByText('The fix stops it here.').closest('li');
    expect(note?.previousElementSibling).toBe(step('Runs a shell command.'));
    expect(step('Reads the token.')).toHaveAttribute('data-stopped', 'true');
    expect(step('Runs a shell command.')).not.toHaveAttribute('data-stopped');
  });

  test('greys stopped steps without striking them through', () => {
    // given
    const source = css;
    // when
    const struck = source.includes('line-through');
    // then
    expect(struck).toBe(false);
  });

  test('shows no stop note without fixStopsAfter', () => {
    // given
    // when
    render(<AttackStory steps={plain} />);
    // then
    expect(screen.queryByText('The fix stops it here.')).not.toBeInTheDocument();
    expect(step('Reads the token.')).not.toHaveAttribute('data-stopped');
  });
});
