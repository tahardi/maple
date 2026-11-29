import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';

const root = join(import.meta.dirname, '..', '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sources(path);
    }

    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function read(path: string): string {
  return readFileSync(join(root, path), 'utf8');
}

describe('untrusted content', () => {
  test('only CodeBlock renders an HTML string', () => {
    // given
    const files = sources(join(root, 'src/renderer/src'));
    // when
    const html = files
      .filter((f) => /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(root, f));
    // then
    expect(html).toEqual(['src/renderer/src/shell/markdown/CodeBlock.tsx']);
  });

  test('no dependency renders raw HTML', () => {
    // given
    const pkg = JSON.parse(read('package.json')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    // when
    const names = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
    // then
    expect(names).not.toContain('rehype-raw');
  });

  test('the main window is locked down', () => {
    // given
    const index = read('src/main/index.ts');
    // when
    const built = index.includes('webPreferences: webPreferences(');
    const locked = index.includes('lockDown(window.webContents');
    // then
    expect(built).toBe(true);
    expect(locked).toBe(true);
  });

  test('make installs with install scripts off', () => {
    // given
    const makefile = read('Makefile');
    // when
    const safe = makefile.includes('npm ci --ignore-scripts');
    const plain = /^\t@?npm ci\s*$/m.test(makefile);
    // then
    expect(safe).toBe(true);
    expect(plain).toBe(false);
  });
});
