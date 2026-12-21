import { EventEmitter } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseSuggestedBatch } from '@shared/prompts/suggestedBatch';
import { parseTriageMark } from '@shared/prompts/triageMark';
import type { TriageMark } from '@shared/types/jira/triageMark';
import { errorText } from '@shared/errors/errorText';
import type { Logger } from '@main/app/log/log';

const RETRY_MS = 1000;
const MARKDOWN_EDGES = /^[\s*_`]+|[\s*_`]+$/g;

type Events = {
  batch: [projectKey: string, keys: string[]];
  triage: [projectKey: string, mark: TriageMark];
};

function plainLines(answer: string | null): string[] {
  return (answer ?? '').split('\n').map((line) => line.replace(MARKDOWN_EDGES, ''));
}

export class PlannerAnswers extends EventEmitter<Events> {
  private readonly reading = new Set<string>();

  constructor(
    private readonly read: (sessionId: string) => Promise<string | null>,
    private readonly log: Logger,
  ) {
    super();
  }

  async stopped(projectKey: string, sessionId: string): Promise<void> {
    if (this.reading.has(projectKey)) {
      return;
    }
    this.reading.add(projectKey);
    try {
      let lines = plainLines(await this.read(sessionId));
      if (parseSuggestedBatch(lines.join('\n')) === null) {
        await sleep(RETRY_MS);
        lines = plainLines(await this.read(sessionId));
      }
      for (const mark of lines.flatMap((line) => parseTriageMark(line) ?? [])) {
        this.emit('triage', projectKey, mark);
      }
      const keys = parseSuggestedBatch(lines.join('\n'));
      if (keys !== null) {
        this.emit('batch', projectKey, keys);
      }
    } catch (err) {
      this.log.warn('session', 'failed', { operation: 'readPlannerAnswer', sessionId, error: errorText(err) });
    } finally {
      this.reading.delete(projectKey);
    }
  }
}
