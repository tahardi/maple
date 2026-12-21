import { shell } from 'electron';
import { z } from 'zod';
import { appLogger, logFailure, type Logger } from '@main/app/log/log';
import { readSnapshot } from '@main/vault/snapshots';
import {
  createFolder,
  createNote,
  duplicateNote,
  listNotes,
  openInObsidian,
  readNote,
  renameFolder,
  renameNote,
  trashNote,
  writeNote,
} from '@main/vault/vault';
import { vaultWrites } from '@main/vault/vaultWrites';
import { projectsDir } from '@main/sessions/transcripts/transcripts';
import { anchorholdSearch } from '@main/vault/anchorhold/anchorholdSearch';
import { currentVaults } from '@main/vault/anchorhold/vaultCatalog';
import type { Vaults } from '@main/vault/anchorhold/vaults';
import { splitVaultPath } from '@shared/vault/splitVaultPath';
import type { IpcDeps } from './index';
import { tabIdArg } from './args';
import { handle } from './handle';

type InVault = { vault: string; root: string; path: string };

function inVault(vaults: Vaults, fullPath: string): InVault {
  const split = splitVaultPath(fullPath);
  if (split === null) {
    throw new Error(`reading vault: ${fullPath} names no vault`);
  }
  const root = vaults.vaults.find((v) => v.name === split.vault);
  if (root === undefined) {
    throw new Error(`reading vault: no vault named ${split.vault}`);
  }
  return { vault: root.name, root: root.path, path: split.path };
}

async function locate(fullPath: string): Promise<InVault> {
  return inVault(await currentVaults(), fullPath);
}

async function locatePair(from: string, to: string, error: string): Promise<[InVault, InVault]> {
  const vaults = await currentVaults();
  const pair: [InVault, InVault] = [inVault(vaults, from), inVault(vaults, to)];
  if (pair[0].vault !== pair[1].vault) {
    throw new Error(error);
  }
  return pair;
}

export function registerVault(
  { sessions, watchVault, openNoteWindow, runner, home }: IpcDeps,
  logger: Logger = appLogger,
): void {
  handle('vault', 'list', z.tuple([]), () =>
    logFailure(logger, 'vault', { operation: 'vault:list', args: [] }, async () => {
      const { vaults, saveVault } = await currentVaults();
      const present = vaults.filter((v) => v.exists);
      watchVault(present.map((v) => v.path));
      const notes = await Promise.all(
        present.map(async (v) => (await listNotes(v.path)).map((n) => ({ ...n, path: `${v.name}/${n.path}` }))),
      );
      return {
        vaults: present.map((v) => ({ name: v.name, shared: v.shared, recall: v.recall, save: v.name === saveVault })),
        notes: notes.flat(),
      };
    }),
  );
  handle('vault', 'search', z.tuple([z.string().trim().min(1).max(200)]), (query) =>
    logFailure(logger, 'vault', { operation: 'vault:search', args: [query] }, () => anchorholdSearch(query)),
  );
  handle('vault', 'read', z.tuple([z.string().max(4096)]), (path) =>
    logFailure(logger, 'vault', { operation: 'vault:read', args: [path] }, async () => {
      const note = await locate(path);
      return readNote(note.root, note.path);
    }),
  );
  handle('vault', 'write', z.tuple([z.string().max(4096), z.string().max(2_097_152)]), (path, text) =>
    logFailure(logger, 'vault', { operation: 'vault:write', args: [path] }, async () => {
      const note = await locate(path);
      return writeNote(note.root, note.path, text);
    }),
  );
  handle('vault', 'createNote', z.tuple([z.string().max(4096)]), (path) =>
    logFailure(logger, 'vault', { operation: 'vault:createNote', args: [path] }, async () => {
      const note = await locate(path);
      return createNote(note.root, note.path);
    }),
  );
  handle('vault', 'createFolder', z.tuple([z.string().max(4096)]), (path) =>
    logFailure(logger, 'vault', { operation: 'vault:createFolder', args: [path] }, async () => {
      const folder = await locate(path);
      return createFolder(folder.root, folder.path);
    }),
  );
  handle('vault', 'trash', z.tuple([z.string().max(4096)]), (path) =>
    logFailure(logger, 'vault', { operation: 'vault:trash', args: [path] }, async () => {
      const note = await locate(path);
      return trashNote(note.root, note.path, (full) => shell.trashItem(full));
    }),
  );
  handle('vault', 'rename', z.tuple([z.string().max(4096), z.string().max(4096)]), (from, to) =>
    logFailure(logger, 'vault', { operation: 'vault:rename', args: [from, to] }, async () => {
      const [a, b] = await locatePair(from, to, 'renaming note: notes cannot move between vaults');
      return renameNote(a.root, a.path, b.path);
    }),
  );
  handle('vault', 'renameFolder', z.tuple([z.string().max(4096), z.string().max(4096)]), (from, to) =>
    logFailure(logger, 'vault', { operation: 'vault:renameFolder', args: [from, to] }, async () => {
      const [a, b] = await locatePair(from, to, 'renaming folder: folders cannot move between vaults');
      return renameFolder(a.root, a.path, b.path);
    }),
  );
  handle('vault', 'duplicate', z.tuple([z.string().max(4096)]), (path) =>
    logFailure(logger, 'vault', { operation: 'vault:duplicate', args: [path] }, async () => {
      const note = await locate(path);
      return `${note.vault}/${await duplicateNote(note.root, note.path)}`;
    }),
  );
  handle('vault', 'openInObsidian', z.tuple([z.string().max(4096)]), (path) =>
    logFailure(logger, 'vault', { operation: 'vault:openInObsidian', args: [path] }, async () => {
      const note = await locate(path);
      return openInObsidian(note.root, note.path, (uri) => shell.openExternal(uri));
    }),
  );
  handle('vault', 'popOut', z.tuple([z.string().max(4096)]), (path) =>
    logFailure(logger, 'vault', { operation: 'vault:popOut', args: [path] }, async () => {
      await locate(path);
      openNoteWindow(path);
    }),
  );
  handle('vault', 'written', z.tuple([tabIdArg]), (tabId) =>
    logFailure(logger, 'vault', { operation: 'vault:written', args: [tabId] }, async () => {
      const vaults = await currentVaults();
      const tab = sessions.get(tabId);
      return tab === null ? [] : vaultWrites(runner, tab.sessionId, vaults, projectsDir(home));
    }),
  );
  handle('vault', 'before', z.tuple([tabIdArg, z.string().max(4096)]), (tabId, path) =>
    logFailure(logger, 'vault', { operation: 'vault:before', args: [tabId, path] }, async () => {
      const vaults = await currentVaults();
      const tab = sessions.get(tabId);
      const note = splitVaultPath(path);
      return tab === null || note?.vault !== vaults.saveVault ? null : readSnapshot(tab.sessionId, note.path);
    }),
  );
}
