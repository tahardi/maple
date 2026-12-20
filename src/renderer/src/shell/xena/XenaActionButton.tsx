import { useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { errorText } from '@shared/errors/errorText';
import type { XenaAction } from '@shared/types/xena/xenaAction';
import type { XenaActionResult } from '@shared/types/xena/xenaActionResult';

type XenaActionButtonProps = {
  action: XenaAction;
  label: string;
  busyLabel: string;
  variant?: 'primary';
  onDone: (result: XenaActionResult) => void;
};

export function XenaActionButton({ action, label, busyLabel, variant, onDone }: XenaActionButtonProps) {
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    void window.maple.xena
      .run(action)
      .catch((err: unknown) => ({ error: errorText(err), output: [] }))
      .then(onDone)
      .finally(() => {
        setBusy(false);
      });
  };
  return <Button label={label} variant={variant} busy={busy} busyLabel={busyLabel} onClick={run} />;
}
