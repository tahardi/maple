export function cardPrompt(key: string, failures: readonly string[] = []): string {
  const command = `/card ${key}`;
  if (failures.length === 0) {
    return command;
  }
  return [command, '', 'Maple could not create these worktrees:', ...failures.map((line) => `- ${line}`)].join('\n');
}
