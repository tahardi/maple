export function noteFromHash(hash: string): string | null {
  const match = /^#note=(.+)$/.exec(hash);
  if (match === null) {
    return null;
  }
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}
