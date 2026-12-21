import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { readXenaGuardrails } from './xenaGuardrails';

async function dirs() {
  const config = await mkdtemp(join(tmpdir(), 'xena-config-'));
  const proxy = await mkdtemp(join(tmpdir(), 'xena-proxy-'));
  await writeFile(join(config, 'vm.yaml'), 'version: 1\ncpus: 8\ngit:\n  name: bot\n');
  await writeFile(
    join(config, 'allowlist.yaml'),
    'version: 1\nhosts:\n  - host: github.com\n  - host: archive.ubuntu.com\n    ports: [80, 443]\n',
  );
  await writeFile(join(config, 'tokend-allowlist.yaml'), 'version: 1\nhosts:\n  - host: api.github.com\n');
  return { config, proxy };
}

describe('readXenaGuardrails', () => {
  test('reads the VM settings and every allowlist', async () => {
    // given
    const { config, proxy } = await dirs();
    await writeFile(join(proxy, 'overlay.yaml'), 'version: 1\nhosts:\n  - host: motd.ubuntu.com\n    ports: [443]\n');
    // when
    const got = await readXenaGuardrails(config, proxy);
    // then
    expect(got).toEqual({
      vm: { version: 1, cpus: 8, git: { name: 'bot' } },
      hosts: ['github.com', 'archive.ubuntu.com (ports 80, 443)'],
      tokenHosts: ['api.github.com'],
      alwaysHosts: ['motd.ubuntu.com (port 443)'],
      errors: [],
    });
  });

  test('names a file it could not read and still shows the rest', async () => {
    // given
    const { config, proxy } = await dirs();
    // when
    const got = await readXenaGuardrails(config, proxy);
    // then
    expect(got.hosts).toEqual(['github.com', 'archive.ubuntu.com (ports 80, 443)']);
    expect(got.alwaysHosts).toEqual([]);
    expect(got.errors).toEqual([expect.stringMatching(/^reading .*overlay\.yaml: /)]);
  });
});
