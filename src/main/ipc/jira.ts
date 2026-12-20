import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Assignee } from '@shared/types/jira/assignee';
import type { BacklogGroup } from '@shared/types/jira/backlogGroup';
import type { Filed } from '@shared/types/jira/filed';
import type { Report } from '@shared/types/jira/report';
import type { Sprint } from '@shared/types/jira/sprint';
import type { Fetched } from '@shared/types/app/fetched';
import type { ProjectConfig } from '@shared/types/config/projectConfig';
import type { JiraCreds } from '@main/jira/readCreds';
import { appLogger, logFailure, logsDir, type Logger } from '@main/app/log/log';
import { logTail, reportDescription } from '@main/jira/report';
import { SprintCache } from '@main/jira/SprintCache';
import type { IpcDeps } from './index';
import { cardKeyArg, projectKeyArg } from './args';
import { handle } from './handle';
import { errorText } from '@shared/errors/errorText';

type Caches = { sprint: SprintCache<Sprint>; backlog: SprintCache<BacklogGroup[]>; people: SprintCache<Assignee[]> };

const PEOPLE_TTL_MS = 600_000;

const newCardArg = z.object({ summary: z.string().trim().min(1).max(255), note: z.string().max(10_000) });

const reportArg = z.object({
  kind: z.enum(['bug', 'feature']),
  title: z.string().trim().min(1).max(255),
  description: z.string().max(10_000),
});

export function registerJira(deps: IpcDeps, logger: Logger = appLogger): void {
  const ready = deps.jira.then(
    (client) => {
      const caches: Caches = {
        sprint: new SprintCache((p: ProjectConfig) => client.activeSprint(p.jiraBoardId)),
        backlog: new SprintCache((p: ProjectConfig) => client.backlog(p.jiraKey, p.jiraBoardId)),
        people: new SprintCache((p: ProjectConfig) => client.assignableUsers(p.jiraKey), PEOPLE_TTL_MS),
      };
      return { caches, client, error: null };
    },
    (err: unknown) => {
      const error = errorText(err);
      logger.warn('jira', 'failed', { operation: 'readCreds', error });
      return { caches: null, client: null, error };
    },
  );
  const serve = async <T>(
    projectKey: string,
    noun: string,
    operation: string,
    pick: (caches: Caches) => SprintCache<T>,
  ): Promise<Fetched<T>> => {
    const project = await deps.project(projectKey);
    if (!project) {
      return { data: null, fetchedAt: null, error: `fetching ${noun}: unknown project ${projectKey}` };
    }
    const { caches, error } = await ready;
    if (!caches) {
      return { data: null, fetchedAt: null, error };
    }
    const got = await pick(caches).get(project);
    if (got.error !== null) {
      logger.warn('jira', 'failed', { operation, projectKey, error: got.error });
    }
    return got;
  };
  handle('jira', 'sprint', z.tuple([projectKeyArg]), (projectKey) =>
    serve(projectKey, 'sprint', 'activeSprint', (c) => c.sprint),
  );
  handle('jira', 'backlog', z.tuple([projectKeyArg]), (projectKey) =>
    serve(projectKey, 'backlog', 'backlog', (c) => c.backlog),
  );
  handle('jira', 'people', z.tuple([projectKeyArg]), (projectKey) =>
    serve(projectKey, 'project people', 'assignableUsers', (c) => c.people),
  );
  handle('jira', 'me', z.tuple([]), async () => {
    try {
      return await (await deps.jira).myself();
    } catch (err) {
      logger.warn('jira', 'failed', { operation: 'myself', error: errorText(err) });
      return null;
    }
  });
  handle(
    'jira',
    'moveToSprint',
    z.tuple([z.number().int().positive(), z.array(cardKeyArg).min(1).max(50)]),
    (sprintId, keys) =>
      logFailure(logger, 'jira', { operation: 'jira:moveToSprint' }, async () => {
        const { caches, client, error } = await ready;
        if (!client) {
          throw new Error(error);
        }
        try {
          await client.moveToSprint(sprintId, keys);
        } finally {
          caches.sprint.clear();
          caches.backlog.clear();
        }
      }),
  );
  handle('jira', 'deleteCards', z.tuple([z.array(cardKeyArg).min(1).max(50)]), (keys) =>
    logFailure(logger, 'jira', { operation: 'jira:deleteCards', count: keys.length }, async () => {
      const { caches, client, error } = await ready;
      if (!client) {
        throw new Error(error);
      }
      try {
        await client.deleteCards(keys);
        logger.info('jira', 'deleted', { keys: keys.join(',') });
      } finally {
        caches.sprint.clear();
        caches.backlog.clear();
      }
    }),
  );
  handle('jira', 'closeCards', z.tuple([z.array(cardKeyArg).min(1).max(50)]), (keys) =>
    logFailure(logger, 'jira', { operation: 'jira:closeCards', count: keys.length }, async () => {
      const { caches, client, error } = await ready;
      if (!client) {
        throw new Error(error);
      }
      try {
        await client.moveToDone(keys);
      } finally {
        caches.sprint.clear();
        caches.backlog.clear();
      }
    }),
  );
  handle('jira', 'newCard', z.tuple([projectKeyArg, newCardArg]), (projectKey, card) =>
    logFailure(logger, 'jira', { operation: 'jira:newCard', projectKey }, async (): Promise<Filed> => {
      const { caches, client, error } = await ready;
      if (!client) {
        throw new Error(error);
      }
      try {
        return await client.createIssue({
          projectKey,
          summary: card.summary,
          description: reportDescription(card.note, null),
          parentKey: null,
          labels: ['needs-refinement'],
        });
      } catch (err) {
        throw new Error(`creating card: ${errorText(err)}`, { cause: err });
      } finally {
        caches.backlog.clear();
      }
    }),
  );
  handle('jira', 'report', z.tuple([reportArg]), (report) =>
    logFailure(logger, 'jira', { operation: 'jira:report', kind: report.kind }, async (): Promise<Filed> => {
      try {
        const client = await deps.jira;
        const filed = await client.createIssue(await reportIssue(report, await deps.jiraCreds));
        logger.info('jira', 'filed', { key: filed.key, kind: report.kind });
        return filed;
      } catch (err) {
        throw new Error(`filing report: ${errorText(err)}`, { cause: err });
      }
    }),
  );
}

async function reportIssue(report: Report, creds: JiraCreds) {
  const bug = report.kind === 'bug';
  const log = bug ? await recentLog(creds) : null;
  return {
    projectKey: 'MPL',
    summary: report.title,
    description: reportDescription(report.description, log),
    parentKey: bug ? 'MPL-70' : null,
    labels: bug ? [] : ['needs-refinement'],
  };
}

async function recentLog(creds: JiraCreds): Promise<string> {
  const text = await readFile(join(logsDir(), 'main.log'), 'utf8').catch(() => '');
  return logTail(text, 200, [creds.token, creds.email], 20_000) || '(no log found)';
}
