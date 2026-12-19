import { useEffect, useState } from 'react';
import styles from './App.module.css';
import { CardTab } from './card/CardTab';
import { HomeTab } from './home/HomeTab';
import { VaultTab } from './vault/VaultTab';
import { BetaTab } from './beta/BetaTab';
import { Notice } from './shell/blocks/Notice';
import { QuitGuard } from './shell/QuitGuard';
import { ReportLauncher } from './shell/ReportLauncher';
import { ShortcutSheet } from './shell/shortcuts/ShortcutSheet';
import { TabErrorBoundary } from './shell/TabErrorBoundary';
import { TabBar } from '@renderer/shell/tabs/TabBar';
import { KeptTabs } from '@renderer/shell/kept/KeptTabs';
import { BetaStatusBar } from '@renderer/shell/channel/BetaStatusBar';
import { BetaMovedBar } from '@renderer/shell/beta/BetaMovedBar';
import { BetaBehindBar } from '@renderer/shell/beta/BetaBehindBar';
import { ReleaseBehindBar } from '@renderer/shell/release/ReleaseBehindBar';
import { useMaple } from './store';

const RELOAD_HINT = 'Fix ~/.config/maple/config.json, then Reload config (Ctrl+Shift+R)';

export function App() {
  const init = useMaple((s) => s.init);
  const configError = useMaple((s) => s.config?.error ?? null);
  const problems = useMaple((s) => s.problems);
  const warnings = useMaple((s) => s.warnings);
  const xenaStatus = useMaple((s) => s.xenaStatus);
  const dismissWarnings = useMaple((s) => s.dismissWarnings);
  const projectKey = useMaple((s) => s.projectKey);
  const tabs = useMaple((s) => s.tabs);
  const activeTabId = useMaple((s) => s.activeTabId);
  const channel = useMaple((s) => s.channel?.channel ?? 'release');
  const [visited, setVisited] = useState<readonly string[]>([]);

  if (projectKey !== null && !visited.includes(projectKey)) {
    setVisited([...visited, projectKey]);
  }

  useEffect(() => {
    void init();
  }, [init]);

  const cardTabs = tabs.filter((t) => t.kind === 'card');
  const vaultTabs = tabs.filter((t) => t.kind === 'vault');
  const betaTab = tabs.find((t) => t.kind === 'beta');
  const tabActive = [...cardTabs, ...vaultTabs, ...(betaTab ? [betaTab] : [])].some((t) => t.id === activeTabId);

  const errors = [...problems.map((p) => p.message), ...(configError === null ? [] : [configError, RELOAD_HINT])];

  return (
    <div className={styles.app} data-channel={channel}>
      {xenaStatus?.red === true && (
        <Notice tone="danger">
          <ul>
            {xenaStatus.reasons.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Notice>
      )}
      {warnings.length > 0 && (
        <Notice tone="warning" onDismiss={dismissWarnings}>
          <ul>
            {warnings.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Notice>
      )}
      {errors.length > 0 && (
        <Notice tone="danger">
          <ul>
            {errors.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Notice>
      )}
      <BetaMovedBar />
      <BetaBehindBar />
      <ReleaseBehindBar />
      <KeptTabs />
      <TabBar />
      {cardTabs.map((tab) => (
        <div key={tab.id} className={styles.slot} hidden={tab.id !== activeTabId}>
          <TabErrorBoundary>
            <CardTab tab={tab} />
          </TabErrorBoundary>
        </div>
      ))}
      {vaultTabs.map((tab) => (
        <div key={tab.id} className={styles.slot} hidden={tab.id !== activeTabId}>
          <TabErrorBoundary>
            <VaultTab tab={tab} />
          </TabErrorBoundary>
        </div>
      ))}
      {betaTab && (
        <div className={styles.slot} hidden={betaTab.id !== activeTabId}>
          <TabErrorBoundary>
            <BetaTab tab={betaTab} />
          </TabErrorBoundary>
        </div>
      )}
      {visited.map((key) => (
        <div key={key} className={styles.slot} hidden={key !== projectKey || tabActive}>
          <TabErrorBoundary>
            <HomeTab projectKey={key} />
          </TabErrorBoundary>
        </div>
      ))}
      <BetaStatusBar />
      <QuitGuard />
      <ShortcutSheet />
      <ReportLauncher />
    </div>
  );
}
