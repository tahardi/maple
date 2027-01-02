import type { Channel } from '@shared/types/app/channel';
import { useCallback, useRef, useState } from 'react';
import { useMaple } from '@renderer/store';
import { ConfirmDialog } from '@renderer/shell/ConfirmDialog';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { useDismiss } from '@renderer/shell/menu/useDismiss';
import { useMenuKeys } from '@renderer/shell/menu/useMenuKeys';
import { errorText } from '@shared/errors/errorText';
import styles from './ChannelMenu.module.css';

const HOST_RISK = 'Vibemode runs unreviewed code on this desktop with your full access.';
const VM_RISK = 'Vibemode runs unreviewed code inside the VM.';
const SESSIONS = "Sessions keep running in this machine's tmux server and come back.";

const ITEMS: readonly { channel: Channel; name: string; detail: string }[] = [
  { channel: 'release', name: 'Release', detail: 'Reviewed and installed with make install' },
  { channel: 'vibe', name: 'Vibemode', detail: 'Unreviewed changes from vibe sessions' },
];

const CONFIRM = {
  release: {
    title: 'Switch to release?',
    body: `Maple closes and reopens as the installed release. ${SESSIONS}`,
    confirmLabel: 'Switch to release',
    busyLabel: 'Switching to release…',
  },
  vibe: {
    title: 'Switch to Vibemode?',
    body: `Maple closes and reopens as Vibemode after building it. ${SESSIONS}`,
    confirmLabel: 'Build and switch to Vibemode',
    busyLabel: 'Building Vibemode…',
  },
} as const;

const MERGE_BLOCKED = {
  ready: null,
  starting: 'A merge is starting.',
  merging: 'A merge is already running.',
  restarting: 'Maple is restarting.',
};

const VM_VIBE_BODY =
  "Maple puts Vibemode's instructions in the VM, builds Vibemode there, opens it in the VM viewer, then closes. " +
  'Touch your YubiKey when asked. Sessions keep running in the VM.';

export function ChannelMenu() {
  const info = useMaple((s) => s.channel);
  const refreshChannel = useMaple((s) => s.refreshChannel);
  const requestMergeMain = useMaple((s) => s.requestMergeMain);
  const mergeBlocked = useMaple((s) => MERGE_BLOCKED[s.mergeMainStatus]);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<Channel | null>(null);
  const [switching, setSwitching] = useState<Channel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(root, open, close);
  const onKeyDown = useMenuKeys(menu, open);

  if (info === null) {
    return null;
  }
  const risk = info.host ? HOST_RISK : VM_RISK;
  const label = info.channel === 'vibe' ? `Vibe · ${info.sha}` : `Release ${info.version}`;
  const switchTo = (to: Channel) => {
    setConfirming(null);
    setSwitching(to);
    setError(null);
    window.maple.app.switchChannel(to).catch((err: unknown) => {
      setSwitching(null);
      setError(errorText(err));
    });
  };

  return (
    <div ref={root} className={styles.channel} data-channel={info.channel}>
      <Button
        label={label}
        haspopup="menu"
        expanded={open}
        busy={switching !== null}
        busyLabel={switching === null ? undefined : CONFIRM[switching].busyLabel}
        onClick={() => {
          if (!open) {
            refreshChannel();
          }
          setOpen(!open);
        }}
      />
      {open && (
        <div ref={menu} role="menu" className={styles.panel} onKeyDown={onKeyDown}>
          {ITEMS.map((item) => {
            const current = item.channel === info.channel;
            const unavailable = !current && !info.switchable;
            const reasonId = `channel-reason-${item.channel}`;
            return (
              <div key={item.channel}>
                <button
                  role="menuitemradio"
                  aria-checked={current}
                  disabled={unavailable}
                  aria-describedby={unavailable ? reasonId : undefined}
                  className={styles.row}
                  onClick={() => {
                    close();
                    if (!current) {
                      setConfirming(item.channel);
                    }
                  }}
                >
                  <span>{item.name}</span>
                  <span className={styles.detail}>{item.detail}</span>
                </button>
                {unavailable && info.reason !== null && (
                  <p id={reasonId} className={styles.reason}>
                    {info.reason}
                  </p>
                )}
              </div>
            );
          })}
          {info.channel === 'vibe' && (
            <div>
              <button
                role="menuitem"
                disabled={mergeBlocked !== null}
                aria-describedby={mergeBlocked === null ? undefined : 'channel-reason-merge'}
                className={styles.row}
                onClick={() => {
                  close();
                  requestMergeMain();
                }}
              >
                Merge main into Vibemode
              </button>
              {mergeBlocked !== null && (
                <p id="channel-reason-merge" className={styles.reason}>
                  {mergeBlocked}
                </p>
              )}
            </div>
          )}
          <Notice tone="warning">{info.host ? `${risk} Xena's walls don't cover it.` : risk}</Notice>
        </div>
      )}
      {error !== null && (
        <div className={styles.error}>
          <Notice
            tone="danger"
            onDismiss={() => {
              setError(null);
            }}
          >
            {error}
          </Notice>
        </div>
      )}
      {confirming !== null && (
        <ConfirmDialog
          title={CONFIRM[confirming].title}
          body={
            confirming === 'vibe' ? `${info.host ? CONFIRM.vibe.body : VM_VIBE_BODY} ${risk}` : CONFIRM[confirming].body
          }
          confirmLabel={CONFIRM[confirming].confirmLabel}
          onConfirm={() => {
            switchTo(confirming);
          }}
          onCancel={() => {
            setConfirming(null);
          }}
        />
      )}
    </div>
  );
}
