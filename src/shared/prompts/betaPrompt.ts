export function betaPrompt(name: string, worktrees: readonly string[], failures: readonly string[]): string {
  const command = ['/beta', ...worktrees, name].join(' ');
  if (failures.length === 0) {
    return command;
  }
  return [command, '', 'Maple could not create these worktrees:', ...failures.map((line) => `- ${line}`)].join('\n');
}
