import { describe, expect, test } from 'vitest';
import { noteFromHash } from './noteFromHash';

describe('noteFromHash', () => {
  test.each([
    { hash: '#note=personal%2FInbox%2FScratch%20pad.md', note: 'personal/Inbox/Scratch pad.md' },
    { hash: '', note: null },
    { hash: '#note=', note: null },
    { hash: '#notes', note: null },
    { hash: '#other=personal%2Fa.md', note: null },
    { hash: '#note=%E0%A4%A', note: null },
  ])('reads $hash as $note', ({ hash, note }) => {
    // when
    const got = noteFromHash(hash);

    // then
    expect(got).toBe(note);
  });
});
