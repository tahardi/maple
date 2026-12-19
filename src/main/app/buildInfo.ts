import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Channel } from '@shared/types/app/channel';

export type BuildInfo = { sha: string; date: string; channel: Channel };

const buildInfoSchema = z.object({
  sha: z.string(),
  date: z.string(),
  channel: z.enum(['release', 'beta']).catch('release'),
});

export async function readBuildInfo(dir: string): Promise<BuildInfo> {
  try {
    return buildInfoSchema.parse(JSON.parse(await readFile(join(dir, 'build.json'), 'utf8')));
  } catch {
    return { sha: 'unknown', date: 'unknown', channel: 'release' };
  }
}

export function aboutDetail(version: string, build: BuildInfo): string {
  return `Version ${version}\nCommit ${build.sha}\nBuilt ${build.date}\nChannel ${build.channel}`;
}
