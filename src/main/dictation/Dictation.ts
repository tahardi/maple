import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MenuItemConstructorOptions } from 'electron';
import type { Logger } from '@main/app/log/log';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { TranscriberConfig } from '@shared/types/config/transcriberConfig';
import type { DictationChoice } from '@shared/types/dictation/dictationChoice';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';
import { dictationText } from './dictationText';

export type DictationDeps = {
  transcribers: () => TranscriberConfig[];
  choice: () => DictationChoice;
  saveChoice: (choice: DictationChoice) => Promise<void>;
  sessions: Pick<SessionManager, 'sendPrompt' | 'write'>;
  transcribe: (transcriber: TranscriberConfig, audioPath: string) => Promise<string>;
  log: Logger;
};

export class Dictation {
  private readonly listeners: (() => void)[] = [];

  constructor(private readonly deps: DictationDeps) {}

  settings(): DictationSettings {
    const { autoSend } = this.deps.choice();
    return {
      transcribers: this.deps.transcribers().map((t) => t.name),
      transcriber: this.selected()?.name ?? null,
      autoSend,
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

  async dictate(tabId: string, audio: Uint8Array): Promise<string> {
    const text = await this.transcribe(audio, tabId);
    if (text === '') {
      return text;
    }
    if (this.deps.choice().autoSend) {
      this.deps.sessions.sendPrompt(tabId, text);
    } else {
      this.deps.sessions.write(tabId, text);
    }
    return text;
  }

  async transcribe(audio: Uint8Array, tabId: string | null = null): Promise<string> {
    const transcriber = this.selected();
    if (transcriber === null) {
      throw new Error('transcribing: no transcribers are set up in config');
    }
    const dir = await mkdtemp(join(tmpdir(), 'maple-dictation-'));
    let text: string;
    try {
      const path = join(dir, 'audio.webm');
      await writeFile(path, audio, { mode: 0o600 });
      text = dictationText(await this.deps.transcribe(transcriber, path));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    this.deps.log.info('session', 'dictation transcribed', {
      tabId,
      transcriber: transcriber.name,
      length: text.length,
    });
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
            click: () => void this.select(name),
          }));
    return [
      { label: 'Start or stop dictation (double-tap Ctrl)', click: toggle },
      { type: 'separator' },
      {
        label: 'Send automatically',
        type: 'checkbox',
        checked: autoSend,
        click: (item) => void this.setAutoSend(item.checked),
      },
      { type: 'separator' },
      ...choices,
    ];
  }

  private selected(): TranscriberConfig | null {
    const all = this.deps.transcribers();
    const saved = this.deps.choice().transcriber;
    return all.find((t) => t.name === saved) ?? all.at(0) ?? null;
  }

  private async save(choice: DictationChoice): Promise<void> {
    await this.deps.saveChoice(choice);
    for (const cb of this.listeners) {
      cb();
    }
  }
}
