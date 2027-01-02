import { describe, expect, test } from 'vitest';
import { fakeRunner } from '@main/testing/fakeRunner';
import { fakeRunnerPty, type FakePty } from '@main/testing/fakeSpawn';
import { Terminals } from './Terminals';

function setup() {
  const ptys: FakePty[] = [];
  const spawnFn = fakeRunnerPty(ptys);
  return { terminals: new Terminals({ runner: fakeRunner({ spawnPty: spawnFn }) }), ptys, spawnFn };
}

describe('Terminals', () => {
  test('open runs the login shell of the machine in the cwd and sends no environment', () => {
    // given
    const { terminals, ptys } = setup();
    // when
    terminals.open('t1', '/home/dev/Documents/code/wts/card');
    // then
    expect(ptys).toHaveLength(1);
    expect(ptys[0].file).toBe('sh');
    expect(ptys[0].args).toEqual(['-c', 'exec "${SHELL:-bash}" -l']);
    expect(ptys[0].options.cwd).toBe('/home/dev/Documents/code/wts/card');
    expect(ptys[0].options.env).toEqual({});
  });

  test('a second open does not spawn again', () => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    // when
    terminals.open('t1', '/tmp/a');
    // then
    expect(ptys).toHaveLength(1);
  });

  test('open after exit spawns again', () => {
    // given
    const { terminals, ptys } = setup();
    const exits: [string, number][] = [];
    terminals.on('exit', (tabId, code) => exits.push([tabId, code]));
    terminals.open('t1', '/tmp/a');
    ptys[0].emitExit(1);
    // when
    terminals.open('t1', '/tmp/a');
    // then
    expect(exits).toEqual([['t1', 1]]);
    expect(ptys).toHaveLength(2);
  });

  test('write and resize reach the pty', () => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    // when
    terminals.write('t1', 'pwd\r');
    terminals.resize('t1', 100, 30);
    // then
    expect(ptys[0].written).toEqual(['pwd\r']);
    expect(ptys[0].resized).toEqual([[100, 30]]);
  });

  test('an exit from a replaced pty is ignored', () => {
    // given
    const { terminals, ptys } = setup();
    const exits: number[] = [];
    terminals.on('exit', (_tabId, code) => exits.push(code));
    terminals.open('t1', '/tmp/a');
    ptys[0].emitExit(1);
    terminals.open('t1', '/tmp/a');
    // when
    ptys[0].emitExit(2);
    terminals.write('t1', 'ls\r');
    // then
    expect(exits).toEqual([1]);
    expect(ptys[1].written).toEqual(['ls\r']);
  });

  test('the backlog carries over a restart', () => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    ptys[0].emitData('before ');
    ptys[0].emitExit(0);
    // when
    terminals.open('t1', '/tmp/a');
    ptys[1].emitData('after');
    // then
    expect(terminals.backlog('t1')).toBe('before after');
  });

  test.each([
    {
      name: 'a write to an exited shell',
      act: (t: Terminals) => {
        t.write('t1', 'x');
      },
    },
    {
      name: 'a resize of an exited shell',
      act: (t: Terminals) => {
        t.resize('t1', 80, 24);
      },
    },
  ])('$name is dropped', ({ act }) => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    ptys[0].emitExit(0);
    // when
    act(terminals);
    // then
    expect(ptys[0].written).toEqual([]);
    expect(ptys[0].resized).toEqual([]);
  });

  test.each([
    { cols: 0, rows: 24 },
    { cols: 80, rows: 0 },
  ])('resize to $cols x $rows is ignored', ({ cols, rows }) => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    // when
    terminals.resize('t1', cols, rows);
    // then
    expect(ptys[0].resized).toEqual([]);
  });

  test('calls for a tab without a shell do nothing', () => {
    // given
    const { terminals, spawnFn } = setup();
    // when
    terminals.write('t9', 'x');
    terminals.resize('t9', 80, 24);
    terminals.close('t9');
    terminals.closeTab('t9');
    // then
    expect(spawnFn).not.toHaveBeenCalled();
    expect(terminals.backlog('t9')).toBe('');
  });

  test('open after close spawns a fresh shell with an empty backlog', () => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    ptys[0].emitData('old');
    terminals.close('t1');
    // when
    terminals.open('t1', '/tmp/a');
    // then
    expect(ptys).toHaveLength(2);
    expect(terminals.backlog('t1')).toBe('');
  });

  test('close kills the pty', () => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    // when
    terminals.close('t1');
    // then
    expect(ptys[0].killed).toBe(true);
    expect(terminals.backlog('t1')).toBe('');
  });

  test('closeTab kills the tab shell and its extra shells only', () => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    terminals.open('t1:2', '/tmp/a');
    terminals.open('t10', '/tmp/b');
    // when
    terminals.closeTab('t1');
    // then
    expect(ptys.map((p) => p.killed)).toEqual([true, true, false]);
    expect(terminals.backlog('t1:2')).toBe('');
  });

  test('closeTab kills the extra shells after the first shell was closed', () => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    terminals.open('t1:2', '/tmp/a');
    terminals.close('t1');
    // when
    terminals.closeTab('t1');
    // then
    expect(ptys[1].killed).toBe(true);
  });

  test('closeAll kills every pty', () => {
    // given
    const { terminals, ptys } = setup();
    terminals.open('t1', '/tmp/a');
    terminals.open('t2', '/tmp/b');
    // when
    terminals.closeAll();
    // then
    expect(ptys.map((p) => p.killed)).toEqual([true, true]);
  });

  test('data is emitted and the backlog keeps only the last 200,000 characters', () => {
    // given
    const { terminals, ptys } = setup();
    const data: [string, string][] = [];
    terminals.on('data', (tabId, chunk) => data.push([tabId, chunk.slice(0, 1)]));
    terminals.open('t1', '/tmp/a');
    // when
    ptys[0].emitData('a'.repeat(150_000));
    ptys[0].emitData('b'.repeat(100_000));
    // then
    expect(data).toEqual([
      ['t1', 'a'],
      ['t1', 'b'],
    ]);
    expect(terminals.backlog('t1')).toBe('a'.repeat(100_000) + 'b'.repeat(100_000));
  });
});
