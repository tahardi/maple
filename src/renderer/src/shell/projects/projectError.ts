import { PROJECT_FIELDS } from './projectFields';

const PROJECT_PATH = /^saving config: projects\.(\d+)\.(\w+)[^:]*: (.*)$/s;

export function projectError(error: string, projects: readonly Record<string, unknown>[]): string {
  const [, index, key, message] = PROJECT_PATH.exec(error) ?? [];
  const field = PROJECT_FIELDS.find((f) => f.key === key);
  if (field === undefined) {
    return error;
  }
  const name = projects.at(Number(index))?.name;
  const project = typeof name === 'string' ? name : `project ${String(Number(index) + 1)}`;
  return `saving config: ${field.label} of ${project}${message.startsWith('must ') ? ' ' : ': '}${message}`;
}
