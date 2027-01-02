import { useEffect, useState } from 'react';
import { Notice } from '@renderer/shell/blocks/Notice';
import { useMaple } from '@renderer/store';
import type { XenaRelease } from '@shared/types/xena/xenaRelease';
import { IN_PLACE, recipeNeed } from './recipeNeed';
import { XenaActionButton } from './XenaActionButton';
import { RestartSessionsButton } from './RestartSessionsButton';

export const XENA_RELEASE_MS = 15 * 60_000;

export function XenaUpdateBar() {
  const recipe = useMaple((s) => s.xenaStatus?.vmRecipe);
  const [release, setRelease] = useState<XenaRelease | null>(null);
  const result = useMaple((s) => s.xenaResult);
  const [lastResult, setLastResult] = useState(result);
  const [lastDetail, setLastDetail] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [hiddenRelease, setHiddenRelease] = useState<string | null>(null);

  useEffect(() => {
    const check = () => {
      window.maple.xena.release().then(setRelease, () => undefined);
    };
    check();
    const timer = setInterval(check, XENA_RELEASE_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);

  const need = recipeNeed(recipe);
  const readable = recipe !== undefined && (recipe.ok || need !== null);
  if (readable && recipe.detail !== lastDetail) {
    setLastDetail(recipe.detail);
    setHidden(false);
  }
  const updated = result !== null && result.action === 'update' && result.error === null;
  if (result !== lastResult) {
    setLastResult(result);
    if (updated) {
      setHidden(true);
    }
  }

  const hide = () => {
    setHidden(true);
  };
  const clearResult = () => {
    useMaple.setState({ xenaResult: null });
  };

  return (
    <>
      {need === 'update' && !hidden && (
        <Notice tone="info" onDismiss={hide}>
          The Xena VM needs an update for {recipe?.detail.replace(IN_PLACE, '')}.{' '}
          <XenaActionButton
            action="update"
            label="Update VM"
            variant="primary"
            busyLabel="Updating the VM; approve the password prompt…"
          />
        </Notice>
      )}
      {need === 'rebuild' && !hidden && (
        <Notice tone="warning" onDismiss={hide}>
          Xena VM needs a rebuild: {recipe?.detail}. Run <code>make vm-rebuild</code> in the Xena checkout. It replaces
          the VM and its disk.
        </Notice>
      )}
      {release?.updateAvailable === true && release.latest !== hiddenRelease && (
        <Notice
          tone="info"
          onDismiss={() => {
            setHiddenRelease(release.latest);
          }}
        >
          Xena {release.latest} is out; this computer has {release.installed}. Install it with <code>make install</code>{' '}
          in the Xena checkout.
        </Notice>
      )}
      {result !== null && result.error !== null && (
        <Notice tone="danger" onDismiss={clearResult}>
          {result.error}
        </Notice>
      )}
      {updated && (
        <Notice tone="info" onDismiss={clearResult}>
          Xena VM updated. Claude sessions already open keep the old Claude Code until you restart them.{' '}
          <RestartSessionsButton />
        </Notice>
      )}
    </>
  );
}
