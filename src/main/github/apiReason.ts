import { z } from 'zod';

const apiErrorSchema = z.object({
  message: z.string().optional(),
  errors: z.array(z.union([z.string(), z.object({ message: z.string() })])).optional(),
});

export function apiReason(stdout: string, stderr: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return stderr;
  }
  const body = apiErrorSchema.safeParse(parsed);
  if (!body.success) {
    return stderr;
  }
  const reasons = (body.data.errors ?? []).map((e) => (typeof e === 'string' ? e : e.message));
  return reasons.length > 0 ? reasons.join('; ') : (body.data.message ?? stderr);
}
