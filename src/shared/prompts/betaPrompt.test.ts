import { describe, expect, test } from 'vitest';
import { betaPrompt } from './betaPrompt';

describe('betaPrompt', () => {
  const worktrees = ['/w/maple-beta', '/w/dotclaude-beta'];

  test('names both worktrees and the session', () => {
    // given
    const name = 'Beta: x';
    // when
    const prompt = betaPrompt(name, worktrees, []);
    // then
    expect(prompt).toBe('/beta /w/maple-beta /w/dotclaude-beta Beta: x');
  });

  test('adds the worktree failures', () => {
    // given
    const failures = ['/w/maple-beta: x', '/w/dotclaude-beta: y'];
    // when
    const prompt = betaPrompt('Beta: x', worktrees, failures);
    // then
    expect(prompt).toBe(
      [
        '/beta /w/maple-beta /w/dotclaude-beta Beta: x',
        '',
        'Maple could not create these worktrees:',
        '- /w/maple-beta: x',
        '- /w/dotclaude-beta: y',
      ].join('\n'),
    );
  });
});
