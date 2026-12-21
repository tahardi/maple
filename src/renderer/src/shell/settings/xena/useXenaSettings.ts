import { useEffect, useRef, useState } from 'react';
import { XENA_FILES, type XenaFile } from '@shared/types/xena/xenaFile';
import type { XenaSettings } from '@shared/types/xena/xenaSettings';
import { snapshot } from '../sections/snapshot';

type Raw = Record<string, unknown>;
type Drafts = Partial<Record<XenaFile, Raw>>;

type XenaDraft = {
  files: XenaSettings['files'] | null;
  drafts: Drafts;
  edit: (file: XenaFile, settings: Raw) => void;
  changed: () => XenaFile[];
  save: (file: XenaFile) => Promise<string | null>;
};

function draftsOf(files: XenaSettings['files']): Drafts {
  return Object.fromEntries(
    XENA_FILES.flatMap((file) => {
      const shown = files[file];
      const draft = shown?.exists === false ? {} : (shown?.settings ?? null);
      return draft === null ? [] : [[file, draft]];
    }),
  );
}

export function useXenaSettings(): XenaDraft {
  const [files, setFiles] = useState<XenaSettings['files'] | null>(null);
  const [drafts, setDrafts] = useState<Drafts>({});
  const loaded = useRef<Partial<Record<XenaFile, string>>>({});

  useEffect(() => {
    window.maple.xena.settings().then(
      (result) => {
        if (result.error !== null) {
          return;
        }
        const next = draftsOf(result.files);
        loaded.current = Object.fromEntries(Object.entries(next).map(([file, draft]) => [file, snapshot(draft)]));
        setFiles(result.files);
        setDrafts(next);
      },
      () => undefined,
    );
  }, []);

  return {
    files,
    drafts,
    edit: (file, settings) => {
      setDrafts((old) => ({ ...old, [file]: settings }));
    },
    changed: () =>
      XENA_FILES.filter((file) => {
        const draft = drafts[file];
        return draft !== undefined && snapshot(draft) !== loaded.current[file];
      }),
    save: async (file) => {
      const draft = drafts[file] ?? {};
      const failed = await window.maple.xena.saveSettings(file, draft);
      if (failed === null) {
        loaded.current[file] = snapshot(draft);
      }
      return failed;
    },
  };
}
