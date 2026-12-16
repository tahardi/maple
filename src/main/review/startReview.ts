import { posix } from 'node:path';
import type { WorktreePlan } from '@main/git/cardWorktree/worktreePlan';
import type { SessionManager } from '@main/sessions/SessionManager';
import { errorText } from '@shared/errors/errorText';
import { reviewPrompt } from '@shared/prompts/reviewPrompt';
import type { ProjectConfig } from '@shared/types/config/projectConfig';
import type { TabState } from '@shared/types/tabs/tabState';
import type { CardPr } from './cardPr';

export type StartReviewDeps = {
  sessions: Pick<SessionManager, 'list' | 'reviewCard' | 'sendPrompt'>;
  project: (projectKey: string) => Promise<ProjectConfig | null>;
  worktreesDir: () => string;
  findPr: (repos: readonly string[], cardKey: string) => Promise<CardPr>;
  prepare: (plan: WorktreePlan) => Promise<'created' | 'updated'>;
};

export function startReview(deps: StartReviewDeps): (projectKey: string, cardKey: string) => Promise<TabState> {
  const { sessions } = deps;
  const openTab = (projectKey: string, cardKey: string): TabState | null =>
    sessions.list().find((tab) => tab.projectKey === projectKey && tab.cardKey === cardKey) ?? null;

  async function checkOut(projectKey: string, cardKey: string): Promise<void> {
    const project = await deps.project(projectKey);
    if (project === null) {
      throw new Error(`unknown project ${projectKey}`);
    }
    const { repo, branch } = await deps.findPr([project.repo, ...project.otherRepos], cardKey);
    const name = repo.slice(repo.indexOf('/') + 1);
    const worktreesDir = deps.worktreesDir();
    await deps.prepare({
      repo: posix.join(posix.dirname(worktreesDir), name),
      path: posix.join(worktreesDir, `${name}-${cardKey.toLowerCase()}-review`),
      branch,
    });
  }

  return async (projectKey, cardKey) => {
    const plain = openTab(projectKey, cardKey);
    if (plain !== null && plain.review !== true) {
      return plain;
    }
    try {
      await checkOut(projectKey, cardKey);
      const open = openTab(projectKey, cardKey);
      if (open?.review !== true) {
        return sessions.reviewCard(projectKey, cardKey);
      }
      sessions.sendPrompt(open.id, reviewPrompt(cardKey));
      return open;
    } catch (err) {
      throw new Error(`opening review: ${errorText(err)}`, { cause: err });
    }
  };
}
