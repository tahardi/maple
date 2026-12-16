import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { Fetched } from '@shared/types/app/fetched';
import type { Finding } from '@shared/types/findings/finding';
import type { FindingsFile } from '@shared/types/findings/findingsFile';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import { applyDecision, applyOverride } from '@shared/findings/applyDecision';
import { awaitingHandover } from '@shared/findings/awaitingHandover';
import { applyDecisionsPrompt } from '@shared/prompts/applyDecisionsPrompt';
import { errorText } from '@shared/errors/errorText';
import { appLogger, type Logger } from '@main/app/log/log';
import { readFindings, readFindingsWithJson } from '@main/findings/readFindings';
import { queueFindings } from '@main/findings/queueFindings';
import { saveFindings } from '@main/findings/saveFindings';
import { readDecisions } from '@main/findings/decisions/readDecisions';
import { saveDecisions } from '@main/findings/decisions/saveDecisions';
import { pushDecisions } from '@main/findings/decisions/pushDecisions';
import type { StoredDecision } from '@main/findings/decisions/storedDecision';
import { recordsOf } from '@main/findings/decisions/recordsOf';
import { trustDecisions } from '@main/findings/decisions/trustDecisions';
import { pollFindings } from '@main/findings/pollFindings';
import { readReviewDrafts } from '@main/findings/reviews/readReviewDrafts';
import type { IpcDeps } from './index';
import { tabIdArg } from './args';
import { emit } from './emit';
import { handle } from './handle';

const findingIdArg = z.string().min(1).max(20);
const fingerprintArg = z.string().max(64);
const severityArg = z.enum(['high', 'medium', 'low']).nullable();
const decisionArg = z
  .object({
    kind: z.enum(['fix-now', 'fix-later', 'accept-risk', 'not-real']),
    reason: z.string().min(1).max(500).nullable(),
  })
  .nullable();

export function registerFindings(
  { sessions, status, window, findingsDir, decisionsDir, runner }: IpcDeps,
  logger: Logger = appLogger,
): void {
  const vmDecisions = join(dirname(findingsDir), 'decisions');

  const push = async (key: string, decisions: readonly StoredDecision[]): Promise<void> => {
    if (vmDecisions !== decisionsDir) {
      await pushDecisions(runner, vmDecisions, key, decisions);
    }
  };

  const record = async (key: string, decisions: readonly StoredDecision[]): Promise<void> => {
    await saveDecisions(decisionsDir, key, decisions);
    await push(key, decisions);
  };

  const trusted = async (file: FindingsFile, key: string): Promise<FindingsFile> =>
    trustDecisions(file, await readDecisions(decisionsDir, key));

  const change = async (
    tabId: string,
    operation: string,
    doing: string,
    edit: (file: FindingsFile, raw: FindingsFile) => FindingsFile,
    after: (key: string) => void = () => undefined,
  ): Promise<void> => {
    try {
      const key = sessions.get(tabId)?.cardKey ?? null;
      if (key === null) {
        throw new Error(`${doing}: tab has no card`);
      }
      await queueFindings(key, async () => {
        if (status.statuses().some((s) => s.tabId === tabId && s.dot === 'working')) {
          throw new Error(`${doing}: Claude is working`);
        }
        const read = await readFindingsWithJson(runner, findingsDir, key);
        if (read === null) {
          throw new Error(`${doing}: no findings for ${key}`);
        }
        const { file, json } = read;
        if (file.card !== key) {
          throw new Error(`${doing}: ${key}.json is for ${file.card}`);
        }
        const edited = edit(await trusted(file, key), file);
        const findings = edited.findings.map((f, i) => ({
          ...f,
          applied: file.findings[i].applied,
          handedOver: undefined,
          fingerprint: undefined,
        }));
        await saveFindings(runner, findingsDir, { ...edited, findings }, json);
        await record(key, recordsOf(edited));
        after(key);
      });
    } catch (err) {
      logger.warn('findings', 'failed', { operation, tabId, error: errorText(err) });
      throw err;
    }
  };

  for (const dir of [findingsDir, join(findingsDir, 'reviews')]) {
    try {
      pollFindings(runner, dir, () => {
        emit(window(), 'findings', 'onChanged');
      });
    } catch (err) {
      logger.warn('findings', 'failed', { operation: 'pollFindings', args: [dir], error: errorText(err) });
    }
  }

  handle('findings', 'get', z.tuple([tabIdArg]), async (tabId): Promise<Fetched<FindingsFile>> => {
    const key = sessions.get(tabId)?.cardKey ?? null;
    if (key === null) {
      return { data: null, error: null, fetchedAt: null };
    }
    try {
      const data = await queueFindings(key, async () => {
        const read = await readFindings(runner, findingsDir, key);
        if (read === null) {
          return null;
        }
        const stored = await readDecisions(decisionsDir, key);
        const trustedFile = trustDecisions(read, stored);
        const records = recordsOf(trustedFile);
        if (!isDeepStrictEqual(records, stored)) {
          await saveDecisions(decisionsDir, key, records);
          try {
            await push(key, records);
          } catch (err) {
            logger.warn('findings', 'failed', { operation: 'pushDecisions', tabId, error: errorText(err) });
          }
        }
        return trustedFile;
      });
      return { data, error: null, fetchedAt: new Date().toISOString() };
    } catch (err) {
      const error = errorText(err);
      logger.warn('findings', 'failed', { operation: 'findings:get', tabId, error });
      return { data: null, error, fetchedAt: null };
    }
  });

  handle('findings', 'drafts', z.tuple([tabIdArg]), async (tabId): Promise<Fetched<ReviewDrafts>> => {
    const key = sessions.get(tabId)?.cardKey ?? null;
    if (key === null) {
      return { data: null, error: null, fetchedAt: null };
    }
    try {
      const data = await readReviewDrafts(runner, findingsDir, key);
      return { data, error: null, fetchedAt: new Date().toISOString() };
    } catch (err) {
      const error = errorText(err);
      logger.warn('findings', 'failed', { operation: 'findings:drafts', tabId, error });
      return { data: null, error, fetchedAt: null };
    }
  });

  handle(
    'findings',
    'decide',
    z.tuple([tabIdArg, findingIdArg, fingerprintArg, decisionArg]),
    (tabId, id, fingerprint, decision) =>
      change(tabId, 'findings:decide', 'deciding finding', (file) =>
        applyDecision(file, id, fingerprint, decision, new Date().toISOString()),
      ),
  );

  handle('findings', 'apply', z.tuple([tabIdArg]), (tabId) =>
    change(
      tabId,
      'findings:apply',
      'applying decisions',
      (file, raw) => {
        if (!sessions.isAlive(tabId)) {
          throw new Error('applying decisions: the session is not running');
        }
        const handing = (f: Finding, i: number): boolean => awaitingHandover(f) && raw.findings[i].applied === null;
        if (!file.findings.some(handing)) {
          throw new Error('applying decisions: nothing to hand over');
        }
        return { ...file, findings: file.findings.map((f, i) => (handing(f, i) ? { ...f, handedOver: true } : f)) };
      },
      (key) => {
        sessions.sendPrompt(tabId, applyDecisionsPrompt(key));
      },
    ),
  );

  handle(
    'findings',
    'override',
    z.tuple([tabIdArg, findingIdArg, fingerprintArg, severityArg]),
    (tabId, id, fingerprint, severity) =>
      change(tabId, 'findings:override', 'overriding severity', (file) =>
        applyOverride(file, id, fingerprint, severity),
      ),
  );
}
