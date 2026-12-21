import { useEffect, useState } from 'react';
import { SettingsDialog } from './SettingsDialog';

export function SettingsLauncher() {
  const [open, setOpen] = useState(false);

  useEffect(
    () =>
      window.maple.config.onSettingsRequested(() => {
        if (document.querySelector('dialog[open]') === null) {
          setOpen(true);
        }
      }),
    [],
  );

  if (!open) {
    return null;
  }
  return (
    <SettingsDialog
      onClose={() => {
        setOpen(false);
      }}
    />
  );
}
