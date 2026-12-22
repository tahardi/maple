import { appLogger } from '@main/app/log/log';
import { configDir } from '@main/app/config/config';
import { EMPTY_LIST, loadSessionList, type SessionListFile } from './sessionListFile';

export async function loadVibeList(dir: string = configDir()): Promise<SessionListFile> {
  const vibe = await loadSessionList('vibe.json', dir);
  if (vibe !== EMPTY_LIST) {
    return vibe;
  }
  const beta = await loadSessionList('beta.json', dir);
  if (beta === EMPTY_LIST) {
    return beta;
  }
  appLogger.info('session', 'reading the vibe list from beta.json', { sessions: beta.sessions.length });
  return { ...beta, sessions: beta.sessions.map((s) => ({ ...s, name: s.name.replace(/^Beta: /, 'Vibe: ') })) };
}
