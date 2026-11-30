import { join } from 'node:path';
import type { FindingsFile } from '@shared/types/findings/findingsFile';
import { errorText } from '@shared/errors/errorText';
import type { Runner } from '@main/remote/runner';
import { writeAtomic } from '@main/remote/writeAtomic';
import { isRecord } from '@main/util/isRecord';

const KEY = /^[A-Z][A-Z0-9]*-\d+$/;

function withBase(file: FindingsFile, base: unknown): unknown {
  if (!isRecord(base)) {
    return file;
  }
  const baseFindings = Array.isArray(base.findings) ? base.findings.filter(isRecord) : [];
  const findings = file.findings.map((finding) => {
    const old = baseFindings.find((f) => f.id === finding.id);
    return old === undefined ? finding : { ...old, ...finding, chips: old.chips ?? finding.chips, visual: old.visual };
  });
  return { ...base, ...file, findings };
}

export async function saveFindings(
  runner: Runner,
  dir: string,
  file: FindingsFile,
  base: unknown = null,
): Promise<void> {
  if (!KEY.test(file.card)) {
    throw new Error(`saving findings: bad card key ${file.card}`);
  }

  const name = `${file.card}.json`;
  try {
    await writeAtomic(runner, join(dir, name), JSON.stringify(withBase(file, base), null, 2));
  } catch (err) {
    throw new Error(`saving findings: ${name}: ${errorText(err)}`);
  }
}
