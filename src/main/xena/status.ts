import { z } from 'zod';
import type { Runner as CommandRunner } from '@main/app/preflight';
import { appLogger, type Logger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import type { XenaStatus } from '@shared/types/app/xenaStatus';

export const XENA_STATUS_MS = 30_000;
export const XENA_STATUS_TIMEOUT_MS = 20_000;

const NOT_FOUND = 127;

const versionSchema = z.object({ version: z.number() });

const statusSchema = z.object({
  version: z.literal(1),
  cut: z.boolean(),
  health: z.array(z.object({ name: z.string(), ok: z.boolean(), detail: z.string() })),
  alerts: z.array(z.object({ time: z.string(), rule: z.string(), severity: z.string() })),
  guard: z.object({ last_run: z.string(), passed: z.boolean() }),
  audit: z.object({ last_run: z.string(), drift: z.number() }),
  vm_versions: z.object({ xena: z.string(), dotclaude: z.string(), claude_code: z.string() }).nullish(),
});

type Status = z.infer<typeof statusSchema>;

function plural(n: number, word: string): string {
  return `${String(n)} ${word}${n === 1 ? '' : 's'}`;
}

function reasonsFor(s: Status): string[] {
  return [
    ...(s.cut ? ['VM network is cut'] : []),
    ...s.health
      .filter((h) => !h.ok)
      .map((h) => (h.detail === '' ? `${h.name} is down` : `${h.name} is down: ${h.detail}`)),
    ...(s.alerts.length > 0 ? [plural(s.alerts.length, 'open alert')] : []),
    ...(s.guard.last_run !== '' && !s.guard.passed ? ['guardrail suite failed'] : []),
    ...(s.audit.drift > 0 ? [`audit found ${plural(s.audit.drift, 'drift')}`] : []),
  ];
}

type Parsed = Pick<XenaStatus, 'reasons' | 'vmVersions' | 'vmRecipe'>;

function parsedFrom(s: Status): Parsed {
  const versions = s.vm_versions;
  const recipe = s.health.find((h) => h.name === 'vm-recipe');
  return {
    reasons: reasonsFor(s),
    ...(versions != null && {
      vmVersions: { xena: versions.xena, dotclaude: versions.dotclaude, claudeCode: versions.claude_code },
    }),
    ...(recipe !== undefined && { vmRecipe: { ok: recipe.ok, detail: recipe.detail } }),
  };
}

function parse(stdout: string): Parsed | null {
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    return null;
  }

  const version = versionSchema.safeParse(json);
  if (!version.success) {
    return null;
  }

  if (version.data.version !== 1) {
    return { reasons: [`reading xena status: unknown version ${String(version.data.version)}`] };
  }

  const status = statusSchema.safeParse(json);
  return status.success ? parsedFrom(status.data) : null;
}

function fallback(code: number, stderr: string): string {
  if (code === NOT_FOUND) {
    return 'xena is not installed';
  }

  if (stderr.startsWith('timing out after')) {
    return 'xena status timed out';
  }

  return 'reading xena status: unreadable output';
}

export async function xenaStatus(
  run: CommandRunner,
  logger: Logger = appLogger,
  now: () => Date = () => new Date(),
): Promise<XenaStatus> {
  const result = await run('xena', ['status', '--json'], undefined, XENA_STATUS_TIMEOUT_MS);

  const parsed = parse(result.stdout);
  if (parsed === null) {
    logger.warn('app', 'failed', { operation: 'xenaStatus', code: result.code, stderr: result.stderr.trim() });
  }

  const read = parsed ?? { reasons: [fallback(result.code, result.stderr)] };
  return { ...read, red: read.reasons.length > 0, checkedAt: now().toISOString() };
}

export function watchXenaStatus(
  run: CommandRunner,
  onStatus: (s: XenaStatus) => void,
  intervalMs: number = XENA_STATUS_MS,
): () => void {
  let running: Promise<void> | null = null;

  const check = (): void => {
    if (running !== null) {
      return;
    }

    running = xenaStatus(run)
      .then(onStatus)
      .catch((err: unknown) => {
        appLogger.warn('app', 'failed', { operation: 'watchXenaStatus', error: errorText(err) });
      })
      .finally(() => {
        running = null;
      });
  };

  check();
  const timer = setInterval(check, intervalMs);
  return () => {
    clearInterval(timer);
  };
}
