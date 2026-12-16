import { z } from 'zod';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import { isRepoPath } from '@main/github/reviewDiff';

const text = z.string().max(4000);

const placed = {
  id: z.string().min(1).max(20),
  path: z.string().min(1).max(4096).refine(isRepoPath, 'not a path inside the repo'),
  line: z.number().int().min(1),
  body: text.min(1),
};

const comment = z.discriminatedUnion('kind', [
  z.object({ ...placed, kind: z.literal('review'), severity: z.null() }),
  z.object({ ...placed, kind: z.literal('security'), severity: z.enum(['high', 'medium', 'low']) }),
]);

export const reviewDraftsSchema: z.ZodType<ReviewDrafts> = z.object({
  version: z.literal(1),
  card: z.string().max(40),
  headSha: z.string().regex(/^[0-9a-f]{40}$/),
  summary: text,
  comments: z
    .array(comment)
    .max(50)
    .superRefine((comments, ctx) => {
      const seen = new Set<string>();
      for (const { id } of comments) {
        if (seen.has(id)) {
          ctx.addIssue({ code: 'custom', message: `id ${id} is repeated` });
        }
        seen.add(id);
      }
    }),
});
