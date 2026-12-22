import { describe, expect, test } from 'vitest';
import { vibePrompt } from './vibePrompt';

describe('vibePrompt', () => {
  const worktrees = ['/w/maple-vibe', '/w/dotclaude-vibe'];

  test('names both worktrees and the session', () => {
    // given
    const name = 'Vibe: x';
    // when
    const prompt = vibePrompt(name, worktrees, []);
    // then
    expect(prompt).toBe('/vibe /w/maple-vibe /w/dotclaude-vibe Vibe: x');
  });

  test('adds the worktree failures', () => {
    // given
    const failures = ['/w/maple-vibe: x', '/w/dotclaude-vibe: y'];
    // when
    const prompt = vibePrompt('Vibe: x', worktrees, failures);
    // then
    expect(prompt).toBe(
      [
        '/vibe /w/maple-vibe /w/dotclaude-vibe Vibe: x',
        '',
        'Maple could not create these worktrees:',
        '- /w/maple-vibe: x',
        '- /w/dotclaude-vibe: y',
      ].join('\n'),
    );
  });

  test('adds the ask after the failures', () => {
    // when
    const prompt = vibePrompt('Vibe: x', worktrees, ['/w/maple-vibe: x'], 'Merge main into vibe.');
    // then
    expect(prompt).toBe(
      [
        '/vibe /w/maple-vibe /w/dotclaude-vibe Vibe: x',
        '',
        'Maple could not create these worktrees:',
        '- /w/maple-vibe: x',
        '',
        'Ask: Merge main into vibe.',
      ].join('\n'),
    );
  });
});
