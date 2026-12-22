import type { z } from 'zod';

export function parseXena<T>(schema: z.ZodType<T>, stdout: string): T | null {
  try {
    return schema.safeParse(JSON.parse(stdout)).data ?? null;
  } catch {
    return null;
  }
}
