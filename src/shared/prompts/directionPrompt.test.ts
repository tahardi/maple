import { describe, expect, test } from 'vitest';
import type { Card } from '../types/jira/card';
import { directionPrompt } from './directionPrompt';

function card(key: string, overrides: Partial<Card> = {}): Card {
  return {
    key,
    summary: `Summary ${key}`,
    status: 'To Do',
    points: null,
    labels: [],
    blockedBy: [],
    epic: null,
    assignee: null,
    descriptionMd: 'long description that must not be sent',
    url: `https://jira.example/browse/${key}`,
    ...overrides,
  };
}

describe('directionPrompt', () => {
  test('sends the direction and one short line per card', () => {
    // given
    const cards = [
      card('DIG-1', { epic: { key: 'DIG-9', summary: 'Vault', color: null }, labels: ['parallelizable'] }),
      card('DIG-2', { status: 'In Progress', blockedBy: [{ key: 'DIG-1', status: 'To Do' }] }),
    ];
    // when
    const prompt = directionPrompt('DIG', 'Focus on the\nvault search', cards);
    // then
    expect(prompt).toContain('My new direction for DIG: Focus on the vault search');
    expect(prompt).toContain('DIG-1 | To Do | Vault | parallelizable | Summary DIG-1');
    expect(prompt).toContain('DIG-2 | In Progress | - | blocked by DIG-1 | Summary DIG-2');
    expect(prompt).not.toContain('long description');
  });

  test('asks for one mark line per card and ends with the batch line', () => {
    // given
    const cards = [card('DIG-1')];
    // when
    const prompt = directionPrompt('DIG', 'x', cards);
    // then
    expect(prompt).toContain('MAPLE-REWORK: <key>');
    expect(prompt).toContain('MAPLE-DROP: <key>');
    expect(prompt.endsWith('MAPLE-BATCH: KEY-1, KEY-2 (or MAPLE-BATCH: none).')).toBe(true);
  });
});
