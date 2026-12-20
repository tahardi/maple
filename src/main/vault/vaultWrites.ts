import { extname, isAbsolute, relative, resolve } from 'node:path';
import { z } from 'zod';
import { isInside } from '@main/util/paths';
import type { Runner } from '@main/remote/runner';
import { transcriptFiles } from '@main/sessions/transcripts/transcripts';
import type { VaultRoot, Vaults } from '@main/vault/anchorhold/vaults';

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);
const ANCHORHOLD_TOOLS = new Set([
  'mcp__anchorhold__anchorhold_write_note',
  'mcp__plugin_anchorhold_anchorhold__anchorhold_write_note',
]);
const GATEWAY_TOOLS = new Set(['mcp__vault__write_note']);

const toolUse = z.object({ type: z.literal('tool_use'), name: z.string(), input: z.record(z.string(), z.unknown()) });

const assistantLine = z.object({
  type: z.literal('assistant'),
  message: z.object({ content: z.array(z.unknown()) }),
});

function vaultFor(vaults: Vaults, raw: string, name: string, input: Record<string, unknown>): VaultRoot | undefined {
  if (FILE_TOOLS.has(name) && isAbsolute(raw)) {
    return vaults.vaults.find((v) => isInside(v.path, raw));
  }
  const wanted = ANCHORHOLD_TOOLS.has(name) && typeof input.vault === 'string' ? input.vault : vaults.saveVault;
  return vaults.vaults.find((v) => v.name === wanted);
}

function notePath(vaults: Vaults, name: string, input: Record<string, unknown>): string | null {
  const noteTool = ANCHORHOLD_TOOLS.has(name) || GATEWAY_TOOLS.has(name);
  const picked = FILE_TOOLS.has(name) ? input.file_path : noteTool ? input.path : null;
  const bare = typeof picked === 'string' && picked !== '' && !picked.endsWith('/') && extname(picked) === '';
  const raw = noteTool && bare ? `${picked}.md` : picked;
  if (typeof raw !== 'string' || !raw.endsWith('.md')) {
    return null;
  }
  const vault = vaultFor(vaults, raw, name, input);
  if (vault === undefined) {
    return null;
  }
  const full = resolve(vault.path, raw);
  return isInside(vault.path, full) ? `${vault.name}/${relative(vault.path, full)}` : null;
}

export async function vaultWrites(runner: Runner, sessionId: string, vaults: Vaults, root: string): Promise<string[]> {
  const files = await transcriptFiles(runner, sessionId, root);
  const paths = new Set<string>();
  for (const file of files ?? []) {
    for (const line of (await runner.readFile(file)).toString('utf8').split('\n')) {
      let raw: unknown;
      try {
        raw = JSON.parse(line);
      } catch {
        continue;
      }
      const parsed = assistantLine.safeParse(raw);
      for (const block of parsed.success ? parsed.data.message.content : []) {
        const use = toolUse.safeParse(block);
        const path = use.success ? notePath(vaults, use.data.name, use.data.input) : null;
        if (path !== null) {
          paths.add(path);
        }
      }
    }
  }
  return [...paths].sort((a, b) => a.localeCompare(b));
}
