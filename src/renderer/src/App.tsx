import { useEffect, useState } from 'react';
import styles from './App.module.css';
import { CardTab } from './card/CardTab';
import { HomeTab } from './home/HomeTab';
import { VaultTab } from './vault/VaultTab';
import { SessionsPage } from './sessions/SessionsPage';
import { LIST_KINDS } from '@shared/types/sessionList/listKind';
import { shownPage } from './shell/tabs/shownPage';
import { Notice } from './shell/blocks/Notice';
import { QuitGuard } from './shell/QuitGuard';
import { ReportLauncher } from './shell/ReportLauncher';
import { ProjectsLauncher } from './shell/projects/ProjectsLauncher';
import { SettingsLauncher } from './shell/settings/SettingsLauncher';
import { ShortcutSheet } from './shell/shortcuts/ShortcutSheet';
import { TabErrorBoundary } from './shell/TabErrorBoundary';
import { TabBar } from '@renderer/shell/tabs/TabBar';
import { KeptTabs } from '@renderer/shell/kept/KeptTabs';
import { BetaStatusBar } from '@renderer/shell/channel/BetaStatusBar';
import { VibemodeBar } from '@renderer/shell/beta/VibemodeBar';
import { ReleaseBehindBar } from '@renderer/shell/release/ReleaseBehindBar';
import { XenaUpdateBar } from '@renderer/shell/xena/XenaUpdateBar';
import { useMaple } from './store';

const RELOAD_HINT = 'Fix it in Settings (Ctrl+,), or edit ~/.config/maple/config.json and Reload config (Ctrl+Shift+R)';

export function App() {
  const init = useMaple((s) => s.init);
  const configError = useMaple((s) => s.config?.error ?? null);
  const projects = useMaple((s) => s.config?.data?.projects);
  const problems = useMaple((s) => s.problems);
  const warnings = useMaple((s) => s.warnings);
  const xenaStatus = useMaple((s) => s.xenaStatus);
  const dismissWarnings = useMaple((s) => s.dismissWarnings);
  const projectKey = useMaple((s) => s.projectKey);
  const tabs = useMaple((s) => s.tabs);
  const activeTabId = useMaple((s) => s.activeTabId);
  const page = useMaple((s) => s.page);
  const channel = useMaple((s) => s.channel?.channel ?? 'release');
  const [visited, setVisited] = useState<readonly string[]>([]);

  if (projectKey !== null && !visited.includes(projectKey)) {
    setVisited([...visited, projectKey]);
  }

  useEffect(() => {
    void init();
  }, [init]);

  const homes = visited.filter((key) => projects?.some((p) => p.jiraKey === key) ?? true);
  const cardTabs = tabs.filter((t) => t.kind === 'card');
  const vaultTabs = tabs.filter((t) => t.kind === 'vault');
  const shown = shownPage(tabs, activeTabId, page);
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;
  const tabActive = shown !== null || [...cardTabs, ...vaultTabs].some((t) => t.id === activeTabId);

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
      <VibemodeBar />
      <ReleaseBehindBar />
      <XenaUpdateBar />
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
      {LIST_KINDS.map((kind) => (
        <div key={kind} className={styles.slot} hidden={shown !== kind}>
          <TabErrorBoundary>
            <SessionsPage
              kind={kind}
              active={activeTab?.kind === kind ? activeTab : null}
              tabs={tabs.filter((t) => t.kind === kind)}
            />
          </TabErrorBoundary>
        </div>
      ))}
      {homes.map((key) => (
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
      <SettingsLauncher />
      <ProjectsLauncher />
    </div>
  );
}
