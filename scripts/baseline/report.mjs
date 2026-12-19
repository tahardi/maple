import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { sshCommand } from '../../src/main/remote/sshCommand.ts';
import { projectsDir } from '../../src/main/sessions/transcripts/transcripts.ts';
import { KNOWN_HOSTS, REMOTE_HOST, REMOTE_USER } from '../../src/shared/types/config/remotePatterns.ts';
import { usageDollars } from '../../src/main/sessions/transcripts/usageDollars.ts';

const HOURS = (v) => v.toFixed(1);
const COUNT = (v) => String(Math.round(v * 10) / 10);
const DOLLARS = (v) => v.toFixed(2);

const COLUMNS = [
  ['Card', null],
  ['Summary', null],
  ['In Progress h', HOURS],
  ['In Review h', HOURS],
  ['In Progress to Done h', HOURS],
  ['PR', null],
  ['PR Open to Merge h', HOURS],
  ['Commits After Open', COUNT],
  ['Sync Merges', COUNT],
  ['Review Rounds', COUNT],
  ['Review Comments', COUNT],
  ['CI Runs', COUNT],
  ['CI Failures', COUNT],
  ['Review Minutes', HOURS],
  ['Claude $', DOLLARS],
  ['Hand Minutes', COUNT],
];

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function warn(message) {
  process.stderr.write(`${message}\n`);
}

function printable(text) {
  return text.replace(/[\u0000-\u001f\u007f-\u009f]/g, '?');
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function tryRead(path, read) {
  try {
    return read(path);
  } catch (err) {
    warn(`reading ${path}: ${err.message}`);
    return undefined;
  }
}

function time(text) {
  return Date.parse(text.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
}

function hours(ms) {
  return ms / 3_600_000;
}

function statusHours(card) {
  const moves = card.changelog.histories
    .flatMap((h) => h.items.filter((i) => i.field === 'status').map((i) => ({ at: time(h.created), to: i.toString })))
    .sort((a, b) => a.at - b.at);
  const spent = (status) =>
    moves.some((m) => m.to === status)
      ? hours(moves.reduce((sum, m, i) => (m.to === status && moves[i + 1] ? sum + moves[i + 1].at - m.at : sum), 0))
      : null;
  const start = moves.find((m) => m.to === 'In Progress');
  const done = moves.findLast((m) => m.to === 'Done');
  return {
    'In Progress h': spent('In Progress'),
    'In Review h': spent('In Review'),
    'In Progress to Done h': start && done ? hours(done.at - start.at) : null,
  };
}

function isSyncMerge(message) {
  return message.startsWith('Merge') && /\bmain\b/.test(message);
}

function isClaudeReply(body) {
  return (body ?? '').startsWith('**Claude:**');
}

function prCounts(gh, reviewer) {
  const opened = time(gh.pr.createdAt);
  const commits = gh.timeline.filter((e) => e.event === 'committed');
  const comments = gh.comments.filter((c) => c.user?.login === reviewer && !isClaudeReply(c.body));
  const reviews = gh.reviews.filter(
    (r) =>
      r.user?.login === reviewer &&
      !isClaudeReply(r.body) &&
      (r.body || r.state !== 'COMMENTED' || comments.some((c) => c.pull_request_review_id === r.id)),
  );
  const topLevel = gh.timeline.filter(
    (e) => e.event === 'commented' && e.user?.login === reviewer && !isClaudeReply(e.body),
  );
  const runs = gh.runs.filter((r) => r.event === 'pull_request');
  const reviewMs = reviews.reduce((sum, review) => {
    const times = comments.filter((c) => c.pull_request_review_id === review.id).map((c) => time(c.created_at));
    return times.length ? sum + Math.max(0, time(review.submitted_at) - Math.min(...times)) : sum;
  }, 0);
  return {
    PR: String(gh.pr.number),
    'PR Open to Merge h': hours(time(gh.pr.mergedAt) - opened),
    'Commits After Open': commits.filter((c) => time(c.committer.date) > opened && !isSyncMerge(c.message)).length,
    'Sync Merges': commits.filter((c) => isSyncMerge(c.message)).length,
    'Review Rounds': reviews.length + topLevel.length,
    'Review Comments': comments.length,
    'CI Runs': runs.length,
    'CI Failures': runs.filter((r) => r.conclusion === 'failure').length,
    'Review Minutes': reviewMs / 60_000,
  };
}

function firstUserText(lines) {
  for (const line of lines) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry?.type !== 'user') {
      continue;
    }
    const content = entry.message?.content;
    if (typeof content === 'string') {
      return content;
    }
    return Array.isArray(content) ? content.map((c) => c?.text ?? '').join('\n') : '';
  }
  return '';
}

function cardKey(lines) {
  return /<command-args>(MPL-\d+)\D/.exec(firstUserText(lines))?.[1] ?? null;
}

function sessionDollars(texts) {
  const seen = new Set();
  let dollars = 0;
  for (const text of texts) {
    if (text === undefined) {
      return null;
    }
    for (const line of text.split('\n')) {
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const message = entry?.message;
      const usage = message?.usage;
      if (
        entry.type !== 'assistant' ||
        typeof message.id !== 'string' ||
        typeof message.model !== 'string' ||
        typeof usage?.input_tokens !== 'number' ||
        typeof usage.output_tokens !== 'number' ||
        seen.has(message.id)
      ) {
        continue;
      }
      seen.add(message.id);
      const cost = usageDollars(message.model, usage);
      if (cost === null) {
        return null;
      }
      dollars += cost;
    }
  }
  return dollars;
}

function addDollars(byCard, card, dollars) {
  const prior = byCard.has(card) ? byCard.get(card) : 0;
  byCard.set(card, prior === null || dollars === null ? null : prior + dollars);
}

function readText(path) {
  return tryRead(path, (p) => readFileSync(p, 'utf8'));
}

function localDollars() {
  const root = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects');
  const byCard = new Map();
  if (!existsSync(root)) {
    return byCard;
  }
  for (const project of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const dir = join(root, project.name);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.jsonl'))) {
      const main = join(dir, file);
      const text = readText(main);
      const card = text === undefined ? null : cardKey(text.split('\n'));
      if (!card) {
        continue;
      }
      const subagents = join(dir, file.slice(0, -'.jsonl'.length), 'subagents');
      const others = existsSync(subagents)
        ? readdirSync(subagents)
            .filter((f) => f.endsWith('.jsonl'))
            .map((f) => readText(join(subagents, f)))
        : [];
      addDollars(byCard, card, sessionDollars([text, ...others]));
    }
  }
  return byCard;
}

function vmDollars(remote, configDir) {
  const ssh = { ...remote, keyPath: expandHome(remote.keyPath), knownHostsPath: expandHome(remote.knownHostsPath) };
  const run = (cmd) => {
    const result = spawnSync('ssh', sshCommand(ssh, configDir, cmd), {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    });
    if (result.error || result.status === 255) {
      fail(`reading vm transcripts: ${printable((result.stderr || result.error?.message || '').trim())}`);
    }
    return result;
  };
  const root = projectsDir(`/home/${remote.user}`);
  const byCard = new Map();
  const firsts = run([
    'find',
    root,
    '-mindepth',
    '2',
    '-maxdepth',
    '2',
    '-name',
    '*.jsonl',
    '-exec',
    'grep',
    '-m1',
    '-H',
    '"type":"user"',
    '{}',
    '+',
  ]);
  if (firsts.status !== 0 && firsts.stderr.trim()) {
    warn(`reading vm transcripts: ${printable(firsts.stderr.trim())}`);
  }
  const sessions = new Map();
  for (const line of firsts.stdout.split('\n')) {
    const at = line.indexOf('.jsonl:');
    const card = at === -1 ? null : cardKey([line.slice(at + '.jsonl:'.length)]);
    if (card) {
      sessions.set(line.slice(0, at + '.jsonl'.length), { card, files: [line.slice(0, at + '.jsonl'.length)] });
    }
  }
  if (!sessions.size) {
    return byCard;
  }
  const nested = run(['find', root, '-mindepth', '4', '-maxdepth', '4', '-name', '*.jsonl']);
  for (const path of nested.stdout.split('\n')) {
    const dir = dirname(path);
    if (dir.endsWith('/subagents')) {
      sessions.get(`${dirname(dir)}.jsonl`)?.files.push(path);
    }
  }
  for (const [main, { card, files }] of sessions) {
    const result = run(['cat', '--', ...files]);
    if (result.status !== 0) {
      warn(`reading ${printable(main)}: ${printable(result.stderr.trim())}`);
    }
    addDollars(byCard, card, sessionDollars([result.status === 0 ? result.stdout : undefined]));
  }
  return byCard;
}

function vmRemote(remote) {
  if (typeof remote !== 'object' || remote === null) {
    return null;
  }
  if (typeof remote.host !== 'string' || !REMOTE_HOST.test(remote.host)) {
    fail('reading vm config: remote.host must be a host name or address');
  }
  if (typeof remote.user !== 'string' || !REMOTE_USER.test(remote.user)) {
    fail('reading vm config: remote.user must be a user name');
  }
  if (typeof remote.keyPath !== 'string' || !remote.keyPath) {
    fail('reading vm config: remote.keyPath must be a file');
  }
  if (typeof remote.knownHostsPath !== 'string' || expandHome(remote.knownHostsPath) !== expandHome(KNOWN_HOSTS)) {
    fail(`reading vm config: remote.knownHostsPath must be the Xena pinned host key file at ${KNOWN_HOSTS}`);
  }
  return remote;
}

function cardDollars(config, configDir) {
  const byCard = localDollars();
  const remote = vmRemote(config.remote);
  if (remote) {
    for (const [card, dollars] of vmDollars(remote, configDir)) {
      addDollars(byCard, card, dollars);
    }
  }
  return byCard;
}

function expandHome(path) {
  return typeof path === 'string' ? path.replace(/^~(?=$|\/)/, homedir()) : path;
}

function mapleConfigDir() {
  return process.env.MAPLE_CONFIG_DIR ?? join(homedir(), '.config', 'maple');
}

function mapleConfig() {
  try {
    return readJson(join(mapleConfigDir(), 'config.json')) ?? {};
  } catch {
    return {};
  }
}

function handLogPath(args) {
  const flag = args.indexOf('--hand-log');
  if (flag !== -1) {
    return args[flag + 1] ?? fail('reading hand log: --hand-log needs a file');
  }
  const result = spawnSync('anchorhold', ['status', '--json'], { encoding: 'utf8', timeout: 20_000 });
  if (result.status !== 0) {
    return null;
  }
  const vault = tryParse(result.stdout)?.vault;
  return typeof vault === 'string' ? join(vault, 'Projects', 'Maple', 'Hand Log.md') : null;
}

function tryParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function handMinutes(path) {
  const minutes = new Map();
  if (!path || !existsSync(path)) {
    return minutes;
  }
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = /^\|\s*(MPL-\d+)\s*\|\s*(\d+(?:\.\d+)?)\s*\|/.exec(line);
    if (match) {
      minutes.set(match[1], (minutes.get(match[1]) ?? 0) + Number(match[2]));
    }
  }
  return minutes;
}

function median(values) {
  const sorted = values.filter((v) => typeof v === 'number').sort((a, b) => a - b);
  if (!sorted.length) {
    return null;
  }
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function cell(value, format) {
  if (value === null || value === undefined) {
    return '';
  }
  return format && typeof value === 'number' ? format(value) : String(value).replaceAll('|', '\\|');
}

const args = process.argv.slice(2);
const dataDir = args[0] ?? fail('reading args: usage: report.mjs <dataDir> [--hand-log <file>]');
let cards;
let reviewer;
try {
  reviewer = readJson(join(dataDir, 'meta.json')).reviewer;
  cards = readdirSync(join(dataDir, 'jira'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => tryRead(join(dataDir, 'jira', f), readJson))
    .filter(Boolean);
} catch (err) {
  fail(`reading data dir: ${err.message}`);
}

const config = mapleConfig();
const dollars = cardDollars(config, mapleConfigDir());
const hand = handMinutes(handLogPath(args));
const rows = cards
  .filter((card) => !card.fields.summary.startsWith('[TEST]'))
  .sort((a, b) => Number(a.key.split('-')[1]) - Number(b.key.split('-')[1]))
  .map((card) => {
    const ghPath = join(dataDir, 'gh', `${card.key}.json`);
    return {
      Card: card.key,
      Summary: card.fields.summary,
      ...statusHours(card),
      ...(existsSync(ghPath) ? (tryRead(ghPath, (path) => prCounts(readJson(path), reviewer)) ?? {}) : {}),
      'Claude $': dollars.get(card.key) ?? null,
      'Hand Minutes': hand.get(card.key) ?? null,
    };
  });
const medians = Object.fromEntries(
  COLUMNS.map(([name, format]) => [name, format ? median(rows.map((r) => r[name])) : null]),
);
medians.Card = 'Median';

const line = (cells) => `| ${cells.join(' | ')} |`;
const out = [line(COLUMNS.map(([name]) => name)), line(COLUMNS.map(() => '---'))];
for (const row of [...rows, medians]) {
  out.push(line(COLUMNS.map(([name, format]) => cell(row[name], format))));
}
process.stdout.write(`${out.join('\n')}\n`);
