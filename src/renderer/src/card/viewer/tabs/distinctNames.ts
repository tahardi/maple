import { VAULT_PREFIX } from '@renderer/card/vault/VaultSwitch';
import { baseName } from './baseName';

function folders(path: string): string[] {
  const bare = path.startsWith(VAULT_PREFIX) ? path.slice(VAULT_PREFIX.length) : path;
  return bare.split('/').slice(0, -1);
}

function suffix(path: string, depth: number): string {
  return folders(path).slice(-depth).join('/');
}

export function distinctNames(paths: readonly string[]): Map<string, string> {
  return new Map(
    paths.map((path) => {
      const name = baseName(path);
      const twins = paths.filter((other) => other !== path && baseName(other) === name);
      if (twins.length === 0) {
        return [path, name];
      }
      const most = folders(path).length;
      let depth = 1;
      while (depth < most && twins.some((twin) => suffix(twin, depth) === suffix(path, depth))) {
        depth += 1;
      }
      const where = suffix(path, depth);
      return [path, where === '' ? name : `${name} · ${where}`];
    }),
  );
}
