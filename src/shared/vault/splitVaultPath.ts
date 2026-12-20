export function splitVaultPath(path: string): { vault: string; path: string } | null {
  const slash = path.indexOf('/');
  if (slash <= 0 || slash === path.length - 1) {
    return null;
  }
  return { vault: path.slice(0, slash), path: path.slice(slash + 1) };
}
