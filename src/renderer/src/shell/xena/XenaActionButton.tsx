import { Button } from '@renderer/shell/blocks/Button';
import { useMaple } from '@renderer/store';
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

async function runAction(action: XenaAction): Promise<XenaActionResult> {
  try {
    return await window.maple.xena.run(action);
  } catch (err) {
    return { error: errorText(err), output: [] };
  }
}

export function XenaActionButton({ action, label, busyLabel, variant, onDone }: XenaActionButtonProps) {
  const running = useMaple((s) => s.xenaRunning);
  const blocked = running !== null && running !== action;

  const run = async () => {
    useMaple.setState({ xenaRunning: action });
    const result = await runAction(action);
    useMaple.setState({ xenaRunning: null });
    onDone(result);
  };

  return (
    <Button
      label={label}
      variant={variant}
      busy={running === action}
      busyLabel={busyLabel}
      disabled={blocked}
      reason={blocked ? 'Wait for the other VM command to finish' : null}
      onClick={() => {
        void run();
      }}
    />
  );
}
