import { namedNotes } from './namedNotes';

describe('namedNotes', () => {
  test.each([
    {
      name: 'finds a backticked path',
      description: 'Output: a new vault note `TEE/Attestation/NVIDIA GPU.md`',
      paths: ['personal/Inbox.md', 'personal/TEE/Attestation/NVIDIA GPU.md'],
      want: ['personal/TEE/Attestation/NVIDIA GPU.md'],
    },
    {
      name: 'finds a bare path with spaces',
      description: 'A new section in TEE/Trusted Time Literature Review.md',
      paths: ['personal/TEE/Trusted Time Literature Review.md'],
      want: ['personal/TEE/Trusted Time Literature Review.md'],
    },
    {
      name: 'skips a named path that is not in the vault',
      description: 'Record it in `docs/decisions/x.md`',
      paths: ['personal/Inbox.md'],
      want: [],
    },
    {
      name: 'skips a note whose path ends another named path',
      description: 'Update `Projects/Maple/Notes.md`',
      paths: ['personal/Notes.md', 'personal/Projects/Maple/Notes.md'],
      want: ['personal/Projects/Maple/Notes.md'],
    },
    {
      name: 'skips a note whose path starts another named path',
      description: 'Update TEE/Trusted Time Literature Review.md',
      paths: ['personal/TEE/Trusted Time.md', 'personal/TEE/Trusted Time Literature Review.md'],
      want: ['personal/TEE/Trusted Time Literature Review.md'],
    },
    {
      name: 'finds a path named on its own after it appears inside another path',
      description: 'Update `Projects/Maple/Notes.md`, then Notes.md',
      paths: ['personal/Notes.md', 'personal/Projects/Maple/Notes.md'],
      want: ['personal/Notes.md', 'personal/Projects/Maple/Notes.md'],
    },
    {
      name: 'finds a path after Plan in the middle of a line',
      description: 'See Plan: `Projects/Maple/Roadmap.md`',
      paths: ['personal/Projects/Maple/Roadmap.md'],
      want: ['personal/Projects/Maple/Roadmap.md'],
    },
    {
      name: 'ignores a path on a Plan line',
      description: 'Plan: Projects/Maple/Roadmap.md',
      paths: ['personal/Projects/Maple/Roadmap.md'],
      want: [],
    },
    {
      name: 'ignores a path on a bold Plan line',
      description: '  **Plan:** `Projects/Maple/Roadmap.md`',
      paths: ['personal/Projects/Maple/Roadmap.md'],
      want: [],
    },
    {
      name: 'finds a path on another line than the Plan line',
      description: '**Plan:** `Projects/Maple/Roadmap.md`\nOutput: `Projects/Maple/Roadmap.md`',
      paths: ['personal/Projects/Maple/Roadmap.md'],
      want: ['personal/Projects/Maple/Roadmap.md'],
    },
    {
      name: 'returns a note named twice once',
      description: 'Write `Spike.md`, then link Spike.md',
      paths: ['personal/Spike.md'],
      want: ['personal/Spike.md'],
    },
    {
      name: 'returns nothing for an empty description',
      description: '',
      paths: ['personal/Spike.md'],
      want: [],
    },
    {
      name: 'finds a note by its path inside its vault',
      description: 'Output: `Projects/Ops.md`',
      paths: ['personal/Inbox.md', 'infra/Projects/Ops.md'],
      want: ['infra/Projects/Ops.md'],
    },
    {
      name: 'keeps the order of the vault listing',
      description: 'Write `B.md` and `A.md`',
      paths: ['personal/A.md', 'personal/B.md'],
      want: ['personal/A.md', 'personal/B.md'],
    },
  ])('$name', ({ description, paths, want }) => {
    // given
    const listing: readonly string[] = paths;
    // when
    const got = namedNotes(description, listing);
    // then
    expect(got).toEqual(want);
  });
});
