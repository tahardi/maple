# Maple Architecture

How Maple's parts fit together, and the words we use for them. The README covers setup, config fields, and the
security model; this page covers what happens inside.

## Processes

Maple is one Electron app that drives Claude sessions running in tmux on the Xena VM, reached through `ssh -t`.

- **Main process** (Node). `src/main/index.ts` wires everything at launch: config, saved state, the hook server, the
  session manager, the status engine, the pollers, and the IPC handlers. Code lives in topic folders under `src/main/`.
- **Renderer** (browser, sandboxed). `src/renderer/src/App.tsx` draws the Home tab and the open tabs. App state lives
  in one zustand store, `src/renderer/src/store.ts`. The renderer cannot touch Node, files, or the network.
- **Preload bridge.** `src/preload/index.ts` builds `window.maple` from the shared channel table and is the renderer's
  only way to reach the main process.
- **tmux.** One tmux server in the VM, `tmux -L maple`, holds one tmux session `maple-<tabId>` per tab. Each runs
  `claude`. The main process attaches to it through the runner's `ssh -t` pty and streams the terminal to the renderer.
- **Shell terminals.** A card tab can also open plain shells (`src/main/sessions/Terminals.ts`). They run `bash -l` in
  the VM through the runner, outside tmux, with no environment from the desktop, back the `terminal` IPC area, and
  close on quit.
- **Hook events file.** Each Claude hook runs one `jq` command that turns the hook's stdin into one JSON line and appends it to the file `MAPLE_HOOKS_FILE` names. Maple follows that file through the runner.
- **Outside tools.** `git` runs in the VM through the runner, and so do worktree file reads, metadata, path checks, and
  writes from the viewer. `gh` runs as a desktop child process. Both take argument arrays and timeouts. Jira is called
  over REST by one client, `src/main/jira/JiraClient.ts`. `src/shared/` holds types and pure helpers both sides import.

```mermaid
flowchart LR
  subgraph Renderer["Renderer (sandboxed)"]
    UI["React app + zustand store"] --> API["window.maple"]
  end
  API -->|"invoke / send"| IPC["IPC handlers"]
  IPC -->|"events"| API
  subgraph Main["Main process"]
    IPC --> SM["Session manager"]
    IPC --> SQ["Start queue"]
    SQ --> SM
    SM --> SE["Status engine"]
    HE["Hook events"] --> SE
    HE --> ER["Event recorder"]
    SE -->|"fresh PR"| PP["PR poller"]
    AS["Auto-sync"] -->|"latest PR"| PP
    AS -->|"sync prompt"| SM
    SE --> JC["Jira client"]
  end
  SM -->|"node-pty"| TMUX["tmux -L maple"]
  TMUX --> CL["claude"]
  CL -->|"jq appends"| HF["hooks.jsonl"]
  HF -->|"runner follow"| HE
  PP -->|"gh GraphQL"| GH["GitHub"]
  JC -->|"REST"| JIRA["Jira"]
  SM --> CFG[("config dir")]
  ER --> CFG
```

## IPC Surface

`window.maple` has thirteen areas: `config`, `preflight`, `jira`, `tabs`, `session`, `terminal`, `repo`, `vault`,
`learning`, `pr`, `findings`, `reviews`, and `app`. `src/shared/api/mapleApi.ts` declares them as the `MapleApi` type
and the `IPC_CHANNELS` table. Each area has one API file in `src/shared/api/` (for example `src/shared/api/session.ts`)
and one handler file in `src/main/ipc/` (for example `src/main/ipc/session.ts`).

Every method is one of three channel kinds:

- `invoke`: the renderer asks and awaits an answer. The main process registers it with `handle`
  (`src/main/ipc/handle.ts`) on channel `<area>:<method>`.
- `send`: the renderer fires and forgets, such as keystrokes. Registered with `on` (`src/main/ipc/on.ts`).
- `event`: the main process pushes to the renderer with `emit` (`src/main/ipc/emit.ts`). A method named `onData`
  becomes channel `<area>:data`, plus any keys such as a tab id (`src/shared/api/eventChannel.ts`).

`handle` and `on` check every argument against a zod schema before the handler runs; a bad `invoke` throws and a bad
`send` is dropped. Accepted calls on a fixed list of channels, such as starting, closing, and prompting a tab, are
also recorded in the event log as UI actions (`src/main/events/uiActions.ts`). See the README's Security
Model for what the main process will and won't do for the renderer.

## Session Lifecycle

A **tab** is a saved record (`TabState`); a **session** is the Claude conversation running in it. The session manager,
`src/main/sessions/SessionManager.ts`, owns both and splits the work across `src/main/sessions/manager/`: the tab
registry, the Claude processes, the worktree tracker, and the tab saver.

**Opening.** Starting a card runs, inside `tmux new-session -A` in the VM in the project's `plannerDir` (vault and
learning tabs use the VM home in the VM and `vaultDir` on the desktop):

```text
claude --dangerously-skip-permissions --session-id <new uuid> | --resume <id>  [prompt]
```

A new card gets `--session-id` with a fresh uuid and the card prompt. Reopening a card whose session was closed passes
`--resume <id>` with no prompt; if the transcript is gone, Claude exits at once and Maple starts the tab fresh with the
same id.
Review on someone else's In Review card first checks out their PR branch in its own worktree, then opens a card tab
marked as a review whose prompt is `/card KEY review`, and that tab is never auto-synced or merged from. The tmux
session's environment carries `MAPLE_TAB_ID` and, for card and learning tabs, `MAPLE_FINDINGS_DIR` at
`~/.local/state/maple/findings` in the VM. Card tabs, review tabs included, also get `MAPLE_REVIEWS_DIR` at
`~/.local/state/maple/reviews` in the VM, the folder their review drafts go in. No desktop variable or token crosses
into the session; Claude in the VM uses the Jira bot token Xena installs.

**Reattaching.** An ssh pty that exits with 255 means the link dropped, not Claude. Maple waits five seconds and
reattaches to the same tmux session, up to three times in a row before it reports the exit and the tab shows "Lost the
VM link". Each try first reconnects; while the link is still down the try counts and no ssh starts. Output resets the
count only once a launch has been up for 10 seconds, so the error a failed ssh prints does not.

**Hooks.** Every session gets `MAPLE_HOOKS_FILE`, the events file its hooks append to: `~/.xena/hooks.jsonl` in the VM, or `hooks.jsonl` in the config dir under the local-runner switch with no remote block. Each hook is one `jq` command that reads Claude's stdin and appends one event line keyed on `MAPLE_TAB_ID`. Both the VM's managed settings and Maple's desktop hooks file also set `MAPLE_HOOKS_FILE` in their `env`, which outranks a repo's own settings, so a repo cannot point the hooks at another file. In the VM, Xena installs those commands as managed settings, which also turn the Bash sandbox on, and sessions get no `--settings`. On the desktop, Maple writes the same commands to its hooks file in the config dir and starts each session with `--settings <hooks file>`. The hooks file also forces the Bash sandbox and lets sessions write to Maple's findings folder, which `MAPLE_FINDINGS_DIR` names for card and learning tabs, and to its review drafts folder, which `MAPLE_REVIEWS_DIR` names for card tabs. Maple creates and empties the events file when it prepares the runner, then follows it with `src/main/sessions/hooks/hookEvents.ts`, which drops lines over 64 KB (the runner stops buffering a line once it passes that size), validates the rest, and hands each event to the status engine, the event recorder, and PR events. A Stop for a tab whose card lookup is still running, with no new prompt since it started, is dropped with one warning a minute, so a flood of forged events costs one Jira and GitHub lookup rather than one per line. A Stop that follows a new prompt during a lookup is held, and runs one more lookup when the first ends. Anything in the VM can write the file, so the worst a bad line can do is change status dots.

**Worktrees.** For each card tab the worktree tracker watches `worktreesDir` for folders named after the card key. A
card may have several worktrees; the tab keeps one selected.
The start queue creates every worktree the card names just before it starts the card's session, because Claude Code
makes the `.git/worktrees` folder of the repo a session starts in read-only to the session's sandboxed commands.
`src/main/git/cardWorktree/` reads each `git -C <repo> worktree add <path> -b <branch> --no-track origin/main` command
from the card's Workflow and runs it, one after another, with git hooks off, but only when the repo sits directly in the
folder that holds `worktreesDir`, the path sits directly in `worktreesDir`, is named for the repo and the card key, and
the branch is a plain name. The repo's own git config still applies, so a session that can change it could make the
fetch run a command. When one fails, the rest are still created, and the session starts with that path and its error
under `/card KEY` in its first message. A failure to read the card is only logged. The session then enters the worktree
with Claude Code's worktree tool, which makes its git metadata writable.

**Closing.** Closing a tab kills its tmux session and remembers the card's session id in `closedSessions`. Opening the
same card later resumes that session. Closing a review tab also removes its worktree and local branch in the background,
unless they hold work that is not on the PR.

**Quitting** stops the pollers and the start queue, detaches from the tmux sessions by closing the local ssh ptys
(the sessions keep running in the VM and reattach at the next launch), closes the shell terminals, and waits up to
two seconds for the event recorder to finish writing.

**Launch.** Maple loads `config.json` and `state.json`, then `src/main/sessions/restore.ts` reopens every saved tab with
its session id, so each one resumes. A tab whose project is gone from config, or that fails to open, is kept in
`state.json` with the reason. Kept tabs are listed above the tab bar, where each can be discarded, and every config
reload retries them, so a tab comes back once its project does. If config is missing at launch, restore waits until
the user saves it.

**Start queue.** Every Start goes through `src/main/sessions/StartQueue.ts`, shared by all projects. A card starts at
once when nothing is queued and the limits allow; otherwise it waits in the queue, saved in `state.json`. A queued
card waits for `room` (`maxWorking` tabs already working), `cpu` (load per core over `maxLoadPerCore`), `memory`
(free memory under `minFreeMegabytes`), or `pace` (less than `startGapSeconds` since the last start, once
`startAtOnce` tabs are working or other cards are already queued). The load and memory readings are the VM's:
`src/main/sessions/VmLoad.ts` reads them over the runner every 15 s and keeps the last good reading. Until the first
reading lands, the VM counts as busy, so cards wait for `cpu` rather than start blind; a failed read logs a warning
and keeps the last reading. The queue skips a card assigned to someone other than Taylor and reports who has it; an
unassigned card, or a Jira failure during the check, still lets the card start.

**Startup checks.** `src/main/app/preflight.ts` checks each tool where it runs. On the desktop, where Maple's own Jira
and GitHub calls run: `gh`, `gh auth status`, `ssh`, and the Jira credentials file. In the VM, over the runner:
`claude`, `git`, `tmux`, and Claude's folder trust for each planner dir in the VM's `~/.claude.json`. There is no
desktop sandbox check: VM sessions follow Xena's managed settings.

## Status Dot

Each tab has one status dot. `nextDot` in `src/shared/status/dots.ts` maps an input to a dot, and `StatusEngine` in
`src/main/sessions/StatusEngine.ts` feeds it inputs and emits each change. The on-screen labels come from `DOT_LABELS`.

| State     | On screen        | Meaning                                                              |
| --------- | ---------------- | -------------------------------------------------------------------- |
| `working` | Working          | Claude is running a turn or waiting on background tasks.             |
| `waiting` | Needs you        | Claude stopped and the card is not ready for review.                 |
| `ready`   | Ready for review | Card is In Review with an open PR, and no open PR has failed checks. |
| `merged`  | Merged           | Card is Done.                                                        |
| `idle`    | Idle             | No turn has run, Claude exited mid-turn, or a planner stopped.       |

```mermaid
stateDiagram-v2
  state stop <<choice>>
  [*] --> working: spawn with a prompt
  [*] --> idle: spawn without a prompt
  idle --> working: prompt submitted
  waiting --> working: prompt submitted
  ready --> working: prompt submitted
  merged --> working: prompt submitted
  working --> waiting: permission prompt
  working --> working: Stop with background tasks
  working --> stop: Stop, Esc or Ctrl+C, wait limit
  waiting --> stop: Stop after a permission prompt
  stop --> merged: card is Done
  stop --> ready: In Review, open PRs, no failed checks
  stop --> waiting: anything else, or a lookup failed
  stop --> idle: planner or vault tab
  working --> idle: claude exits
```

The inputs:

- **Spawn** with a prompt is `working`; without one, `idle`.
- **UserPromptSubmit** is `working`.
- **Permission prompt** (a `Notification` hook) is `waiting`.
- **Stop with background tasks** stays `working`. `src/main/sessions/backgroundWait.ts` sorts the task kinds: a
  subagent or workflow waits until the next Stop; a shell task or a session cron waits at most
  `backgroundWaitMinutes`, then runs the Stop check.
- **Stop check.** A Stop hook runs it from any dot, not only `working`. Planner, vault, and learning tabs go to
  `idle`. A card tab looks up the card in Jira and its PRs from the PR poller, waiting for a fresh poll, with a 15 s
  timeout each. Done is `merged`; In Review with at least one open PR and no failed checks on any open PR is `ready`;
  anything else, or a failed lookup, is `waiting`.
- **Esc or Ctrl+C** typed while `working` (and not waiting on background tasks) runs the Stop check.
- **Claude exits:** `working` becomes `idle`; other dots stay. A resume that exits within 5 s with no input starts fresh
  instead, so the resume failed mark shows only when the user typed before that quick exit.
- **Resumed tab:** a card tab spawned with `--resume` gets its dot from Jira and its PRs, like a Stop check, but keeps
  `idle` if the lookup fails. A new tab spawned without a prompt only changes, to `merged`, when its card is Done.

Separate from the dot, each tab has a **sync state** set by auto-sync: `queued` while a merge-main prompt waits for the
tab to stop working, and `syncing` while Claude runs it. It clears when that turn ends, the session exits, or the
user switches away while it is still `queued`.

## Pollers

- **PR poller** (`src/main/github/PrPoller.ts`): every 60 s, and again whenever a dot settles, one batched `gh`
  GraphQL call fetches the PR for every worktree of every card tab. It is the only source of PR data: the status
  engine asks it for a fresh result, and auto-sync and the `pr` IPC area read its latest result. It also records which
  repos it searched for each worktree: the GitHub `origin` repo alone, else the repo the folder names, else every
  project repo. `pr.search` serves that, so a card with no PR names only the repos actually searched.
- **Auto-sync** (`src/main/sessions/AutoSync.ts`): every 120 s, and when the active tab changes, it checks the active
  tab only. If the card is In Review and an open PR conflicts with main, it queues a prompt asking Claude to merge
  main, once per PR head.
- **Worktree cleanup** (`src/main/git/worktreeCleanup/WorktreeCleanup.ts`): at start, every 120 s, and when a tab's dot
  turns `merged`, it removes each worktree of a merged card whose PR merged or closed, then its local branch. It skips
  a worktree with uncommitted changes, commits not in the PR, or no branch checked out, logs why, and tries each
  worktree once per PR head.
- **Start queue recheck**: every 15 s, plus on every dot change and tab change, the start queue retries queued cards.
- **VM load** (`src/main/sessions/VmLoad.ts`): every 15 s, one command over the runner reads the VM's load average,
  core count, and free memory for the start queue.
- **Worktree watcher** (`src/main/git/worktreeWatcher.ts`): file-system watches, debounced 300 ms, on `worktreesDir`
  (to find a card's worktrees), on the shown worktree (to refresh its file changes), and on the vault.
  The vault watch (`src/main/vault/vaultWatcher.ts`) is shared by the `vault` and `learning` IPC areas and sends
  `vault.onChanged`.
- **Findings** (`src/main/findings/pollFindings.ts`): every 5 s, one command over the runner lists the findings dir. A
  change sends `findings:changed`, and the card tab re-reads its findings.
- **Review drafts** (`src/main/review/drafts/pollReviewDrafts.ts`): every 5 s, one command over the runner lists the
  review drafts dir. A change sends `reviews:changed`, and the card tab re-reads its review drafts.
- **Renderer refreshes**, each every 60 s: the sprint board (`src/renderer/src/home/useSprint.ts`), the backlog
  (`src/renderer/src/home/backlog/useBacklog.ts`), and the active card tab's card, PR, changes, and cost
  (`src/renderer/src/card/useCardData.ts`).

## Config Dir

`MAPLE_CONFIG_DIR`, default `~/.config/maple`, holds:

- `config.json`: user config, read by `src/main/app/config/config.ts`. See the README's Config section.
- `state.json`: a format `version`, open tabs, closed sessions, the start queue, the notifications toggle, zoom,
  the last chosen project, and seen dots (`src/main/app/state/state.ts`).
- `state.json.1` to `.N`: launch backups, newest first, `stateBackups` kept (`src/main/app/state/backupState.ts`).
- `state.json.corrupt`: an unreadable `state.json`, moved aside at launch.
- `hooksFile.json` and `hooks.jsonl`: the desktop hooks settings and the events file they append to, under the local-runner switch only.
- `logs/main.log`: the main process log with secrets scrubbed (`src/main/app/log/log.ts`).
- `events/<YYYY-MM-DD>.jsonl`: the event log, one file per local day (`src/main/events/eventLog.ts`).
- `snapshots/<sessionId>/`: vault notes as they were before a card session first wrote them
- `snapshots/session`: the active session id on one line, written whenever a session starts or Taylor focuses a tab and removed when no tab is active; the Xena vault gateway reads it to pick the folder a snapshot goes in (`src/main/vault/activeSession.ts`)
  (`src/main/vault/snapshots.ts`).
- `findings/<KEY>.json`: each card's security findings, in the shape the vault note
  `Projects/Maple/Findings Contract.md` gives. Maple creates the folder at launch and reads each file with
  `src/main/findings/readFindings.ts`; a missing file means no findings, and a newer or invalid file shows an error
  in the card's Findings tab. Taylor's decisions and severity overrides are written back to the same file by
  `src/main/findings/saveFindings.ts`, which writes a temp file and renames it over the old one.
- `reviews/<KEY>.json`: the comments a session drafted while reviewing someone else's PR, such as
  `reviews/MPL-525.json`; in the VM the folder is `~/.local/state/maple/reviews`. Maple creates the folder at launch
  and reads each file with `src/main/review/drafts/readReviewDrafts.ts`; a missing
  file means no drafts, and a file that is newer, invalid, or over a limit is refused whole, with the error shown in
  the card's file viewer. After it posts the drafts, Maple empties the summary and comments with
  `src/main/review/drafts/clearReviewDrafts.ts` and keeps the commit, which the session's next review starts from.
- `decisions/<KEY>.json`: Maple's own record of Taylor's decisions and severity overrides, kept outside the findings
  folder that sessions can write (`src/main/findings/decisions/`). Maple shows a decision or override only when this
  record holds it for the same finding id and identity and the same fingerprint: a sha256 of the canonical JSON of the
  fields Taylor judged (severity, title, headline, what, how, impact, defense, chips, visual). One a session writes
  into a findings file is ignored, and a decided finding whose judged text changes shows as undecided again. Each
  record also holds `handedOver`, set only by Apply decisions and cleared when Taylor changes or clears that decision;
  Maple never reads or writes `handedOver` in the findings file. The record also keeps the applied mark: Maple takes a
  finding's `applied` from the findings file only while its decision is handed over, stores it the first time it sees
  it, and keeps showing it even if the session later drops it. Otherwise the file's own `applied` is ignored, though
  Maple writes it back unchanged so the session still skips work it already did.
  Maple sends each finding's fingerprint to the window, and refuses a decision or override whose fingerprint no
  longer matches the file.
- `electron/`: Electron's own data, only when `MAPLE_CONFIG_DIR` is set.

`config.json` and `state.json` each carry a format `version`; a file without one counts as version 1. `state.json` is
at version 2, which added the `learning` tab kind; version 1 files load unchanged. At load,
`src/main/util/upgrade.ts` upgrades an older file one version at a time. A `config.json` from a newer Maple is
shown as a config error. A `state.json` from a newer Maple stays in place: Maple starts with no tabs, shows a notice
naming the file, and does not save state that run.

In the VM home: `.xena/maple-tmux.conf`, config for the `maple` tmux server, rewritten each launch, and
`.local/state/maple/findings/`, where sessions write findings.

Outside it: the Jira credentials file at `MAPLE_JIRA_ENV` (default `~/.config/jira/env`), shared with other tools, and `.maple-try/` in the repo, the throwaway config dir `make try` uses, which holds a copy of that machine's Maple config. Run on the desktop, its sessions share the VM's tmux server; tab ids never collide. Run in the VM, they get their own tmux server in `.maple-try/`.

## Glossary

Terms are sorted A to Z. Dot states use the code's names, with the on-screen label beside them.

- **Apply decisions**: the button at the top of a card's Findings tab, shown while any decided finding is not yet
  handed over and not marked applied. It marks those findings handed over in Maple's decisions record and sends the
  card's session `Run the "Apply Finding Decisions" steps from the /card skill for <KEY>.`, the only way Maple asks
  Claude to act on decisions. It is disabled while Claude is working or the session is not running.
- **Auto-sync**: Maple's check that the active card tab's open PR conflicts with main, after which it asks Claude to
  merge main. See sync state.
- **Card**: a Jira issue, such as `MPL-277`. A card tab runs one Claude session for one card.
- **Event log**: one JSON line per event (session spawn and exit, hooks, dot changes, PR and review events, UI
  actions) in `events/`, kept as a record of what happened.
- **Home**: the first tab, with the sprint board, the backlog, the start queue, and the planner. It has no session of
  its own.
- **Hook**: a command Claude runs on an event such as Stop. Each one appends a line to the hook events file.
- **Hook events file**: `hooks.jsonl`, which hooks append to and Maple follows through the runner.
- **`idle`** (Idle): no turn has run since spawn, Claude exited mid-turn, or a planner, vault, or learning turn ended.
- **Learning**: the pinned tab after Vault, shown when `vaultDir` is set. It lists the lesson notes in
  `Learning/Security/`, one per kind of vulnerability, with their to-learn, learned, and comfortable states, and runs
  its own Claude session in the vault. It is a tab of kind `learning`, one per project.
- **Learning session**: the Learning tab's Claude session. It gets `MAPLE_FINDINGS_DIR` so it can read a finding.
  Maple writes lessons through it with the prompt `/learn <note path>`, sent by Learn now on a finding or by Write
  lesson on a note with pending work. Maple starts the tab with that prompt when it is closed, sends the prompt when it
  is idle, and refuses while it is working or has exited.
- **Learn now / Learn later**: buttons on each finding. Both add a dated entry with the PR link and the code to the
  finding's lesson note, creating the note when needed, and record `lesson` on the finding in the findings file.
  Learn now also asks the Learning session to write the lesson and opens the Learning tab on the note.
- **Lesson note**: a vault note at `Learning/Security/<class>.md` whose frontmatter holds `status`, `comfortable`, quiz
  `grades`, and review answers in `reviews`; Maple's `learning` IPC area lists them, sets `comfortable`, and adds
  finding entries under `## Findings`. The Learn skill writes the `## Lesson` section and a tie-in paragraph under each
  entry; a comfortable note gets only the tie-ins. A note with a `## Lesson` section opens as the lesson page: the
  explanation, how an attack works, a step-by-step code walk in a read-only editor, a multiple-choice quiz, and the
  findings. The main process parses the note's `maple-trace` and `maple-quiz` blocks and keeps the quiz answers until
  grading; each graded attempt appends a dated grade, with the indexes of missed questions, and sets `status: learned`.
  Each quiz ends with up to two review questions from other graded lesson notes, picked by Maple; each review answer is
  saved to its own note's `reviews` and leaves the lesson's score alone.
- **`merged`** (Merged): the card is Done.
- **Planner**: a project's Claude session in its `plannerDir`, shown in the Home tab's planner pane, for planning and
  suggesting batches of cards to start. It is a tab of kind `planner`.
- **PR poller**: the one place PR data comes from; see Pollers.
- **Project**: one entry in `config.json`, tied to a Jira project key, a `plannerDir`, and GitHub repos.
- **`ready`** (Ready for review): the card is In Review with at least one open PR, and no open PR has failed checks.
- **Review drafts**: the comments a session wrote while reviewing someone else's PR. Each shows as plain text under its
  line in the card's file viewer, labelled Draft, and a security one also shows its severity. Changes are made by
  chatting with the session. Approve and Request changes in a review tab's header post them as one GitHub review by
  Taylor: each draft on its line, or in the review's text under the summary when GitHub's diff does not hold that line.
  Maple refuses when the PR has moved past the reviewed commit or the drafts changed since they were shown, never
  merges, and empties the drafts afterwards. Until then nothing has reached GitHub.
- **Review tab**: a card tab on a checkout of someone else's PR branch, opened with Review. Its session runs
  `/card KEY review`, and Maple never auto-syncs or merges from it. Its header has Approve and
  Request changes, which post the review drafts. It shows no action buttons from config, and Make try asks first,
  because it runs the other person's code. A card tab that finds its card's review checkout becomes one too.
- **Session**: one Claude conversation. Its session id survives closing the tab, so reopening the card resumes it.
- **Snapshot**: a copy of a vault note taken before a card session first changes it, so Maple can show the diff.
- **Start queue**: cards waiting to start until the working, load, memory, and pace limits allow.
- **Status dot**: a tab's state, one of `working`, `waiting`, `ready`, `idle`, or `merged`.
- **Sync state**: `queued` or `syncing` while auto-sync's merge-main prompt waits or runs; otherwise none.
- **Tab**: an open session in the window: a card tab, a planner, a vault tab, or a learning tab. Saved in `state.json`.
- **tmux session**: `maple-<tabId>` on the `maple` tmux server, the terminal that holds a tab's `claude` process.
- **Vault**: the Obsidian vault at `vaultDir`. A vault tab runs Claude there; card tabs can browse it read-only.
- **`waiting`** (Needs you): Claude stopped and needs the user, by a permission prompt or because the card is not
  ready for review.
- **`working`** (Working): Claude is running a turn or waiting on background tasks.
- **Worktree**: a git worktree under `worktreesDir` whose folder name holds the card key. A card may have several; its
  tab has one selected.
