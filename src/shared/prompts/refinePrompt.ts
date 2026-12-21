export function refinePrompt(projectKey: string, keys: readonly string[] = [], direction = ''): string {
  const goal = direction.replace(/\s+/g, ' ').trim();
  return [`/refine ${projectKey}`, ...keys, ...(goal === '' ? [] : ['--', goal])].join(' ');
}
