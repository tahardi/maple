import type { Runner } from '@main/remote/runner';
import { appLogger, type Logger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import type { HostLoad } from './StartQueue';

export const LOAD_POLL_MS = 15_000;
export const LOAD_COMMAND = ['sh', '-c', 'cat /proc/loadavg; nproc; grep ^MemAvailable /proc/meminfo'];

const BUSY: HostLoad = { loadAverage: Infinity, cores: 1, freeBytes: 0 };

export function parseLoad(stdout: string): HostLoad | null {
  const [loadLine = '', coresLine = '', memLine = ''] = stdout.trim().split('\n');
  const loadAverage = Number(loadLine.trim().split(/\s+/)[0]);
  const cores = Number(coresLine.trim());
  const kilobytes = Number(/\d+/.exec(memLine)?.[0]);

  if (!loadLine || !coresLine || ![loadAverage, cores, kilobytes].every(Number.isFinite)) {
    return null;
  }
  return { loadAverage, cores, freeBytes: kilobytes * 1024 };
}

export class VmLoad {
  private last: HostLoad | null = null;
  private reading = false;
  private readonly log: Logger;

  constructor(private readonly deps: { runner: Runner; linked?: () => Promise<boolean>; logger?: Logger }) {
    this.log = deps.logger ?? appLogger;
  }

  current(): HostLoad {
    return this.last ?? BUSY;
  }

  async read(): Promise<void> {
    if (this.reading) {
      return;
    }

    this.reading = true;
    try {
      if (this.deps.linked && !(await this.deps.linked())) {
        return;
      }

      const result = await this.deps.runner.exec(LOAD_COMMAND);
      const load = parseLoad(result.stdout);
      if (load === null) {
        const detail = result.stderr.trim();
        throw new Error(`parsing VM load: exit code ${String(result.code)}${detail ? `: ${detail}` : ''}`);
      }

      this.last = load;
    } catch (err) {
      this.log.warn('remote', 'failed', { operation: 'vmLoad', error: errorText(err) });
    } finally {
      this.reading = false;
    }
  }

  start(intervalMs = LOAD_POLL_MS): () => void {
    void this.read();
    const timer = setInterval(() => void this.read(), intervalMs);
    return () => {
      clearInterval(timer);
    };
  }
}
