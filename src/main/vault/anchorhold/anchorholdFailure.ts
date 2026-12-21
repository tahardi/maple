const NOT_FOUND = 127;

export function anchorholdFailure(
  command: 'search' | 'status' | 'index' | 'config show' | 'config set',
  { code, stderr }: { code: number; stderr: string },
  otherwise: (lastLine: string | null) => string,
): string {
  if (code === NOT_FOUND) {
    return "anchorhold is not installed or not on Maple's PATH";
  }
  if (stderr.startsWith('timing out after')) {
    return `anchorhold ${command} timed out`;
  }
  const last = stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .at(-1);
  return otherwise(last ?? null);
}
