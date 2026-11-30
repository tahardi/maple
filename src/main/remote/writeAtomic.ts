import type { Runner } from './runner';

const SCRIPT = [
  'umask 077',
  'tmp=$(mktemp -- "$1.maple.XXXXXXXXXX") || exit 1',
  'trap \'rm -f -- "$tmp"\' EXIT',
  'cat > "$tmp" && mv -fT -- "$tmp" "$1"',
].join('\n');

export async function writeAtomic(runner: Runner, path: string, text: string): Promise<void> {
  const result = await runner.exec(['sh', '-c', SCRIPT, 'sh', path], { input: text });
  if (result.code !== 0) {
    throw new Error(`writing ${path}: ${result.stderr.trim()}`);
  }
}
