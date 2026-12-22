import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { errorText } from '@shared/errors/errorText';
import type { XenaGuardrails } from '@shared/types/xena/xenaGuardrails';
import { logXenaFailure } from './logXenaFailure';

const CONFIG_DIR = '/usr/local/share/xena/config';
const PROXY_DIR = '/var/lib/xena-proxy';

const allowlistSchema = z.object({
  hosts: z.array(z.object({ host: z.string(), ports: z.array(z.number()).optional() })).nullish(),
});

function hostText({ host, ports }: { host: string; ports?: number[] }): string {
  if (ports === undefined || ports.length === 0) {
    return host;
  }
  return `${host} (${ports.length === 1 ? 'port' : 'ports'} ${ports.join(', ')})`;
}

export async function readXenaGuardrails(configDir = CONFIG_DIR, proxyDir = PROXY_DIR): Promise<XenaGuardrails> {
  const errors: string[] = [];
  const fail = (error: string) => {
    logXenaFailure('readXenaGuardrails', error);
    errors.push(error);
  };
  const read = async (path: string): Promise<unknown> => {
    try {
      return parse(await readFile(path, 'utf8')) as unknown;
    } catch (err) {
      fail(`reading ${path}: ${errorText(err)}`);
      return null;
    }
  };
  const hosts = async (path: string): Promise<string[]> => {
    const raw = await read(path);
    if (raw === null) {
      return [];
    }
    const list = allowlistSchema.safeParse(raw);
    if (!list.success) {
      fail(`reading ${path}: the host list is unreadable`);
      return [];
    }
    return (list.data.hosts ?? []).map(hostText);
  };

  const vmPath = join(configDir, 'vm.yaml');
  const raw = await read(vmPath);
  const vm = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (vm === null && raw !== null) {
    fail(`reading ${vmPath}: the VM settings are unreadable`);
  }
  return {
    vm,
    hosts: await hosts(join(configDir, 'allowlist.yaml')),
    tokenHosts: await hosts(join(configDir, 'tokend-allowlist.yaml')),
    alwaysHosts: await hosts(join(proxyDir, 'overlay.yaml')),
    errors,
  };
}
