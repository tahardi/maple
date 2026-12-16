import { z } from 'zod';

export type EventSchemas = Record<string, z.ZodObject>;

const transcriptSchema = z.object({ session: z.string(), offset: z.number() }).nullable();

export const eventSchemas = {
  'session.spawn': z.object({ prompted: z.boolean(), resumed: z.boolean() }),
  'session.exit': z.object({ exitCode: z.number() }),
  'session.interrupt': z.object({}),
  'session.resumeFailed': z.object({ exitCode: z.number().nullable() }),
  'prompt.submitted': z.object({}),
  'permission.prompt': z.object({}),
  'session.stop': z.object({
    transcript: transcriptSchema,
    head: z.string().nullable(),
    backgroundTasks: z.array(z.string()),
  }),
  'session.start': z.object({ source: z.string().nullable(), transcript: transcriptSchema }),

  'card.status': z.object({ from: z.string().nullable(), to: z.string() }),
  'pr.opened': z.object({ repo: z.string(), pr: z.number().int() }),
  'ci.result': z.object({
    repo: z.string(),
    pr: z.number().int(),
    passed: z.number().int(),
    failed: z.number().int(),
    failedChecks: z.array(z.string()),
  }),
  'pr.merged': z.object({ repo: z.string(), pr: z.number().int() }),
  'pr.approved': z.object({ repo: z.string(), pr: z.number().int() }),
  'review.comment': z.object({ repo: z.string(), pr: z.number().int(), length: z.number().int() }),
  'review.reply': z.object({
    repo: z.string(),
    pr: z.number().int(),
    commentId: z.number().int(),
    length: z.number().int(),
  }),
  'review.resolve': z.object({ threadId: z.string(), resolved: z.boolean() }),
  'review.submitted': z.object({
    repo: z.string(),
    pr: z.number().int(),
    event: z.enum(['APPROVE', 'REQUEST_CHANGES']),
    comments: z.number().int(),
  }),

  'ui.action': z.object({
    channel: z.string(),
    action: z.string().nullable(),
    length: z.number().int().nonnegative().nullable(),
  }),
} satisfies EventSchemas;

export type UiActionData = z.infer<(typeof eventSchemas)['ui.action']>;
