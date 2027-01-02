import { expect, test } from '@playwright/test';
import { sandbox } from './fixtures/sandbox';

const cardKey = 'HALO-13';

test.describe('smoke', () => {
  test('starts a card from Home', async () => {
    // given
    const { launch, cleanup } = await sandbox();
    const app = await launch();
    const page = await app.firstWindow();
    const cardTabs = page.getByRole('tab', { name: cardKey });

    try {
      for (const status of ['To Do', 'In Progress', 'In Review', 'Done']) {
        await expect(page.getByRole('region', { name: status, exact: true })).toBeVisible();
      }

      // when
      await page.locator(`[data-key="${cardKey}"]`).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();

      // then
      await expect(cardTabs).toHaveCount(1);
      const terminal = page.locator('.xterm-rows').filter({ hasText: `/card ${cardKey}` });
      await expect(terminal).toContainText('FAKE CLAUDE --dangerously-skip-permissions');
      await expect(terminal).toContainText(`/card ${cardKey}`);

      // when
      await page.getByRole('tab', { name: 'Home', exact: true }).click();
      await page.locator(`[data-key="${cardKey}"]`).click();
      await page.getByRole('button', { name: 'Go to tab', exact: true }).click();

      // then
      await expect(cardTabs).toHaveCount(1);
      await expect(cardTabs).toHaveAttribute('aria-selected', 'true');
    } finally {
      await cleanup(app);
    }
  });

  test('shows Jira unreachable on Home when Jira is down', async () => {
    // given
    const { launch, cleanup } = await sandbox({ jiraDown: true });
    const app = await launch();

    try {
      // when
      const page = await app.firstWindow();

      // then
      await expect(page.getByText('Jira unreachable', { exact: true })).toBeVisible();
      await expect(page.getByRole('region', { name: 'To Do', exact: true })).toHaveCount(0);
    } finally {
      await cleanup(app);
    }
  });

  test('the report form sits above the Claude pane', async () => {
    // given
    const { launch, cleanup } = await sandbox();
    const app = await launch();
    const page = await app.firstWindow();

    try {
      await expect(page.getByRole('region', { name: 'To Do', exact: true })).toBeVisible();
      await expect(page.locator('.xterm-rows').first()).toBeVisible();

      // when
      await app.evaluate(({ Menu }) => {
        const help = Menu.getApplicationMenu()?.items.find((item) => item.label === 'Help');
        help?.submenu?.items.find((item) => item.label === 'Report a bug…')?.click();
      });
      const dialog = page.getByRole('dialog', { name: 'Report a bug or feature' });
      await dialog.getByRole('textbox', { name: 'Title' }).fill('Crash');

      // then
      await dialog.getByRole('button', { name: 'Submit' }).click({ trial: true, timeout: 5000 });
      await dialog.getByRole('button', { name: 'Cancel' }).click({ timeout: 5000 });
      await expect(dialog).toHaveCount(0);
    } finally {
      await cleanup(app);
    }
  });

  test('a card session survives a crash and the relaunched tab reattaches to it', async () => {
    // given
    const { tmux, launch, crash, cleanup } = await sandbox();
    const first = await launch();
    let app = first;

    try {
      const page = await first.firstWindow();
      await page.locator(`[data-key="${cardKey}"]`).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      const terminal = page.locator('.xterm').filter({ hasText: `/card ${cardKey}` });
      await expect(terminal).toContainText('FAKE CLAUDE --dangerously-skip-permissions');
      await terminal.click();
      await page.keyboard.type('typed before the crash');
      await page.keyboard.press('Enter');
      await expect(terminal).toContainText('typed before the crash');
      const sessions = tmux('ls', '-F', '#{session_name}');

      // when
      await crash(first);
      app = await launch();

      // then
      const relaunched = await app.firstWindow();
      await relaunched.getByRole('tab', { name: cardKey }).click();
      const reattached = relaunched.locator('.xterm').filter({ hasText: `/card ${cardKey}` });
      await expect(reattached).toContainText('typed before the crash');
      await expect(reattached).not.toContainText('--resume');
      expect(tmux('ls', '-F', '#{session_name}')).toBe(sessions);
    } finally {
      await cleanup(app);
    }
  });

  test('the Resume button sits above an ended session', async () => {
    // given
    const { launch, cleanup } = await sandbox();
    const app = await launch();
    const page = await app.firstWindow();

    try {
      await page.locator(`[data-key="${cardKey}"]`).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      const terminal = page.locator('.xterm').filter({ hasText: `/card ${cardKey}` });
      await expect(terminal).toContainText('FAKE CLAUDE --dangerously-skip-permissions');
      await terminal.click();

      // when
      await page.keyboard.press('Control+d');

      // then
      await expect(page.getByText(/Session ended/)).toBeVisible();
      await page.getByRole('button', { name: 'Resume', exact: true }).click({ trial: true, timeout: 5000 });
    } finally {
      await cleanup(app);
    }
  });
});
