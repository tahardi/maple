import { expect, test, type Page } from '@playwright/test';
import { sandbox } from './fixtures/sandbox';

const unreachable = "Maple can't reach the VM: nothing answers on port 22";

async function vmSandbox() {
  const box = await sandbox({ vm: true });
  const { vm } = box;
  if (vm === null) {
    throw new Error('starting the SSH stand-in: the sandbox has no VM');
  }
  return { ...box, vm };
}

async function startCard(page: Page, key: string) {
  await page.getByRole('tab', { name: 'Home', exact: true }).click();
  await page.locator(`[data-key="${key}"]`).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const terminal = page.locator('.xterm').filter({ hasText: `/card ${key}` });
  await expect(terminal).toContainText('FAKE CLAUDE --dangerously-skip-permissions');
  return terminal;
}

async function typeLine(page: Page, terminal: ReturnType<Page['locator']>, line: string) {
  await terminal.click();
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}

test.describe('vm', () => {
  test.skip(process.env.MAPLE_E2E_VM !== '1', 'needs the CI SSH stand-in: set MAPLE_E2E_VM=1');

  test('several card sessions in the VM survive a crash and reattach', async () => {
    // given
    const { tmux, launch, crash, cleanup } = await vmSandbox();
    const first = await launch();
    let app = first;

    try {
      const page = await first.firstWindow();
      const lines = { 'HALO-13': 'typed in HALO-13 before the crash', 'HALO-19': 'typed in HALO-19 before the crash' };
      for (const [key, line] of Object.entries(lines)) {
        const terminal = await startCard(page, key);
        await typeLine(page, terminal, line);
        await expect(terminal).toContainText(line);
      }
      const sessions = tmux('ls', '-F', '#{session_name}');

      // when
      await crash(first);
      app = await launch();

      // then
      const relaunched = await app.firstWindow();
      for (const [key, line] of Object.entries(lines)) {
        await relaunched.getByRole('tab', { name: key }).click();
        const reattached = relaunched.locator('.xterm').filter({ hasText: `/card ${key}` });
        await expect(reattached).toContainText(line);
        await expect(reattached).not.toContainText('--resume');
        for (const [other, otherLine] of Object.entries(lines)) {
          if (other !== key) {
            await expect(reattached).not.toContainText(otherLine);
          }
        }
        await typeLine(relaunched, reattached, `typed in ${key} after the crash`);
        await expect(reattached).toContainText(`typed in ${key} after the crash`);
      }
      expect(tmux('ls', '-F', '#{session_name}')).toBe(sessions);
    } finally {
      await cleanup(app);
    }
  });

  test('a card session reattaches after the VM link drops', async () => {
    // given
    const { tmux, launch, cleanup, vm } = await vmSandbox();
    const app = await launch();

    try {
      const page = await app.firstWindow();
      const terminal = await startCard(page, 'HALO-13');
      await typeLine(page, terminal, 'typed before the drop');
      await expect(terminal).toContainText('typed before the drop');
      const sessions = tmux('ls', '-F', '#{session_name}');

      // when
      vm.dropLink();

      // then
      let attempt = 0;
      await expect(async () => {
        attempt += 1;
        const line = `typed after the drop ${String(attempt)}`;
        await typeLine(page, terminal, line);
        await expect(terminal).toContainText(line, { timeout: 2000 });
      }).toPass({ timeout: 30_000 });
      await expect(terminal).toContainText('typed before the drop');
      expect(tmux('ls', '-F', '#{session_name}')).toBe(sessions);
      await expect(page.getByText('Lost the VM link')).toHaveCount(0);
    } finally {
      await cleanup(app);
    }
  });

  test('shows the VM unreachable banner while sshd is down and clears it when it is back', async () => {
    test.setTimeout(150_000);

    // given
    const { launch, cleanup, vm } = await vmSandbox();
    const app = await launch();

    try {
      const page = await app.firstWindow();
      const terminal = await startCard(page, 'HALO-13');
      await typeLine(page, terminal, 'typed before the outage');
      await expect(terminal).toContainText('typed before the outage');

      // when
      vm.dropLink();
      await vm.stop();

      // then
      await expect(page.getByText(unreachable, { exact: true })).toBeVisible({ timeout: 45_000 });
      await expect(page.getByText('Lost the VM link').filter({ visible: true })).toBeVisible({ timeout: 45_000 });

      // when
      await vm.start();

      // then
      await expect(page.getByText(unreachable, { exact: true })).toHaveCount(0, { timeout: 45_000 });
      await page.getByRole('button', { name: 'Resume', exact: true }).filter({ visible: true }).click();
      await expect(terminal).toContainText('typed before the outage');
      await typeLine(page, terminal, 'typed after the outage');
      await expect(terminal).toContainText('typed after the outage');
    } finally {
      await cleanup(app);
    }
  });
});
