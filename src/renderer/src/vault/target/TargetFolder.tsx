import { useState } from 'react';
import { QuickOpen } from '@renderer/card/viewer/quickOpen/QuickOpen';
import styles from './TargetFolder.module.css';

type Props = {
  tabId: string;
  target: string | null;
  saveVault: string | null;
  folders: readonly string[];
  onPick: (folder: string) => void;
};

export function TargetFolder({ tabId, target, saveVault, folders, onPick }: Props) {
  const [picking, setPicking] = useState(false);
  return (
    <div className={styles.target}>
      <span className={styles.name} title={target ?? undefined}>
        {target === null
          ? 'Pick a folder for new items'
          : `New items go in ${target}${target === saveVault ? ' (default)' : ''}`}
      </span>
      <button
        className={styles.change}
        data-variant="link"
        onClick={() => {
          setPicking(true);
        }}
      >
        Change
      </button>
      {picking && (
        <QuickOpen
          tabId={tabId}
          files={folders}
          mode="files"
          label="Pick a folder for new items"
          placeholder="Find a vault or folder"
          onOpen={(folder) => {
            setPicking(false);
            onPick(folder);
          }}
          onClose={() => {
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}
