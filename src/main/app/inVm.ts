import { existsSync } from 'node:fs';

export function inVm(exists: (path: string) => boolean = existsSync): boolean {
  return exists('/etc/xena/vm');
}
