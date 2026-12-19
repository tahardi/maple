export function betaPrompt(
  name: string,
  worktrees: readonly string[],
  failures: readonly string[],
  ask: string | null = null,
): string {
  const lines = [['/beta', ...worktrees, name].join(' ')];
  if (failures.length > 0) {
    lines.push('', 'Maple could not create these worktrees:', ...failures.map((line) => `- ${line}`));
  }
  if (ask !== null) {
    lines.push('', `Ask: ${ask}`);
  }
  return lines.join('\n');
}
