import type { TriageMark } from '../types/jira/triageMark';

const MARK = /^[^\p{L}\p{N}]*MAPLE-(REWORK|DROP): ([A-Z][A-Z0-9]+-\d+)$/u;

export function parseTriageMark(line: string): TriageMark | null {
  const match = MARK.exec(line.trim());
  if (match === null) {
    return null;
  }
  return { kind: match[1] === 'DROP' ? 'drop' : 'rework', key: match[2] };
}
