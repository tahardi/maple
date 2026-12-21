import { z } from 'zod';
import type { Runner } from '@main/remote/runner';
import { transcriptFiles } from '@main/sessions/transcripts/transcripts';

const TAIL_BYTES = 512 * 1024;

const entrySchema = z.object({
  type: z.enum(['user', 'assistant']),
  isSidechain: z.boolean().optional(),
  message: z.object({
    content: z.union([z.string(), z.array(z.object({ type: z.string(), text: z.string().optional() }))]),
  }),
});

function parseEntry(line: string): z.infer<typeof entrySchema> | null {
  try {
    return entrySchema.safeParse(JSON.parse(line)).data ?? null;
  } catch {
    return null;
  }
}

export async function lastAnswer(runner: Runner, sessionId: string, root: string): Promise<string | null> {
  const files = await transcriptFiles(runner, sessionId, root);
  if (files === null) {
    return null;
  }

  const tail = await runner.exec(['tail', '-c', String(TAIL_BYTES), '--', files[0]]);
  if (tail.code !== 0) {
    throw new Error(`reading transcript: ${tail.stderr.trim()}`);
  }

  let answer: string | null = null;
  for (const line of tail.stdout.split('\n')) {
    const entry = parseEntry(line);
    if (entry === null || entry.isSidechain === true) {
      continue;
    }
    const { content } = entry.message;
    const texts = typeof content === 'string' ? [content] : content.flatMap((block) => block.text ?? []);
    if (texts.length > 0) {
      answer = entry.type === 'user' ? null : texts.join('\n');
    }
  }
  return answer;
}
