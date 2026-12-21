import { useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { ConfirmDialog } from '@renderer/shell/ConfirmDialog';
import { useMaple } from '@renderer/store';
import { errorText } from '@shared/errors/errorText';
import type { XenaAction } from '@shared/types/xena/xenaAction';
import type { XenaActionResult } from '@shared/types/xena/xenaActionResult';

type XenaActionButtonProps = {
  action: XenaAction;
  label: string;
  busyLabel: string;
  variant?: 'primary';
  confirm?: { title: string; body: string; label: string };
};

async function runAction(action: XenaAction): Promise<XenaActionResult | null> {
  try {
    return await window.maple.xena.run(action);
  } catch (err) {
    return { error: errorText(err), output: [] };
  }
}

export function XenaActionButton({ action, label, busyLabel, variant, confirm }: XenaActionButtonProps) {
  const running = useMaple((s) => s.xenaRunning);
  const [asking, setAsking] = useState(false);
  const blocked = running !== null && running !== action;

  const run = async () => {
    setAsking(false);
    useMaple.setState({ xenaRunning: action, xenaResult: null });
    const result = await runAction(action);
    useMaple.setState({ xenaRunning: null, xenaResult: result === null ? null : { ...result, action } });
  };

  return (
    <>
      <Button
        label={label}
        variant={variant}
        busy={running === action}
        busyLabel={busyLabel}
        disabled={blocked}
        reason={blocked ? 'Wait for the other VM command to finish' : null}
        onClick={() => {
          if (confirm === undefined) {
            void run();
          } else {
            setAsking(true);
          }
        }}
      />
      {confirm !== undefined && asking && (
        <ConfirmDialog
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.label}
          danger
          onConfirm={() => {
            void run();
          }}
          onCancel={() => {
            setAsking(false);
          }}
        />
      )}
    </>
  );
}
