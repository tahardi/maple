import type { SessionListFile } from './sessionListFile';

export function renameBetaSessions(file: SessionListFile): SessionListFile {
  return { ...file, sessions: file.sessions.map((s) => ({ ...s, name: s.name.replace(/^Beta: /, 'Vibe: ') })) };
}
