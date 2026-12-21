import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MenuItemConstructorOptions } from 'electron';
import { logFailure, type Logger } from '@main/app/log/log';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { TranscriberConfig } from '@shared/types/config/transcriberConfig';
import type { DictationChoice } from '@shared/types/dictation/dictationChoice';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';
import { dictationText } from './dictationText';

export type DictationDeps = {
  transcribers: () => TranscriberConfig[];
  choice: () => DictationChoice;
  saveChoice: (choice: DictationChoice) => Promise<void>;
  sessions: Pick<SessionManager, 'isAlive' | 'sendPrompt' | 'write'>;
  recordPrompt: (tabId: string, text: string) => void;
  transcribe: (transcriber: TranscriberConfig, audioPath: string) => Promise<string>;
  log: Logger;
};

export class Dictation {
  private readonly listeners: (() => void)[] = [];

  constructor(private readonly deps: DictationDeps) {}

  settings(): DictationSettings {
    return {
      transcribers: this.deps.transcribers().map((t) => t.name),
      transcriber: this.selected()?.name ?? null,
      autoSend: this.deps.choice().autoSend,
    };
  }

  onChanged(cb: () => void): void {
    this.listeners.push(cb);
  }

  async select(name: string): Promise<void> {
    await this.save({ ...this.deps.choice(), transcriber: name });
  }

  async setAutoSend(on: boolean): Promise<void> {
    await this.save({ ...this.deps.choice(), autoSend: on });
  }

  async transcribe(audio: Uint8Array, tabId: string | null = null): Promise<string> {
    const transcriber = this.selected();
    if (transcriber === null) {
      throw new Error('transcribing: no transcribers are set up in config');
    }
    const fields = { operation: 'dictate', tabId, transcriber: transcriber.name };
    const text = await logFailure(this.deps.log, 'session', fields, () => this.hear(transcriber, audio));
    this.deps.log.info('session', 'dictation transcribed', {
      tabId,
      transcriber: transcriber.name,
      length: text.length,
    });
    return text;
  }

  async dictate(tabId: string, audio: Uint8Array): Promise<string> {
    const text = await this.transcribe(audio, tabId);
    if (text === '') {
      return text;
    }
    const fields = { operation: 'dictate', tabId, transcriber: this.selected()?.name };
    logFailure(this.deps.log, 'session', fields, () => {
      if (!this.deps.sessions.isAlive(tabId)) {
        throw new Error('sending dictation: the session has ended');
      }
    });
    if (this.deps.choice().autoSend) {
      this.deps.sessions.sendPrompt(tabId, text);
    } else {
      this.deps.sessions.write(tabId, text);
    }
    this.deps.recordPrompt(tabId, text);
    return text;
  }

  menu(toggle: () => void): MenuItemConstructorOptions[] {
    const { transcribers, transcriber, autoSend } = this.settings();
    const choices: MenuItemConstructorOptions[] =
      transcribers.length === 0
        ? [{ label: 'No transcribers in config', enabled: false }]
        : transcribers.map((name) => ({
            label: name,
            type: 'radio',
            checked: name === transcriber,
            click: () => void this.select(name).catch(() => undefined),
          }));
    return [
      { label: 'Start or stop dictation (double-tap Ctrl)', click: toggle },
      { type: 'separator' },
      {
        label: 'Send automatically',
        type: 'checkbox',
        checked: autoSend,
        click: (item) => void this.setAutoSend(item.checked).catch(() => undefined),
      },
      { type: 'separator' },
      ...choices,
    ];
  }

  private async hear(transcriber: TranscriberConfig, audio: Uint8Array): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'maple-dictation-'));
    try {
      const path = join(dir, 'audio.webm');
      await writeFile(path, audio, { mode: 0o600 });
      return dictationText(await this.deps.transcribe(transcriber, path));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  private selected(): TranscriberConfig | null {
    const all = this.deps.transcribers();
    const saved = this.deps.choice().transcriber;
    return all.find((t) => t.name === saved) ?? all.at(0) ?? null;
  }

  private async save(choice: DictationChoice): Promise<void> {
    try {
      await logFailure(this.deps.log, 'session', { operation: 'saveDictationChoice' }, () =>
        this.deps.saveChoice(choice),
      );
    } finally {
      for (const cb of this.listeners) {
        cb();
      }
    }
  }
}
