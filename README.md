# Maple

A personal agentic IDE for running Jira cards with Claude. Built with Electron, React, and TypeScript.

## Requirements

- Node 24 (see `.nvmrc`)
- A C++ toolchain and Python, for building `node-pty`
- tmux, so Claude sessions keep running if Maple crashes

`make` installs dependencies with `npm ci --ignore-scripts`, so no package's install script runs, and then runs Maple's own `postinstall`, which downloads Electron, downloads its headers and checks them against Electron's published checksums, and rebuilds `node-pty`. Do not run plain `npm install` or `npm ci` by hand.

## Usage

```bash
make pre-pr  # install dependencies, then run format, lint, typecheck, and test-unit
make format  # check formatting (npm run format fixes it)
make lint
make typecheck
make audit  # fail on high or critical npm advisories, except those listed in scripts/audit/ignore.txt
make package  # build Maple and package it into dist/linux-unpacked
make test-unit  # run the unit tests
make test-e2e  # build the app and run the Playwright smoke test (needs a display and tmux, so not in the sandbox)
make test-all  # run test-unit, test-live, and test-e2e
make clean  # delete node_modules and build and test output
make run     # start the app in development mode (needs a display, so not in the sandbox)
make try  # start a separate Maple with its own tabs and sessions, safe to close next to your main one; see "Trying a branch"
make try-clean  # stop anything `make try` left running in this worktree and delete its config copy
make vibe  # fetch, build, and open the vibe branch the way Maple (H) runs; quit Maple (H) first; see "Vibe"
make test-live  # check Maple's assumptions against the real claude, Jira, and GitHub
make install-apparmor  # install the AppArmor profile Maple needs, with sudo
make install  # build Maple, copy it to ~/.local/share/maple/app, and add the Maple (VM) and Maple (H) launchers
```

Run `make install-apparmor` once before the first `make install`, and again whenever `resources/apparmor/maple` changes; `make install` tells you when it is missing or out of date. It needs sudo. The Claude sandbox and Electron's own sandbox need user namespaces, which Ubuntu allows only for programs with an AppArmor profile, so without it the installed Maple may not start. Claude sessions run in the VM, so the profile matters for them only when `MAPLE_LOCAL_RUNNER=1` runs them locally.

Maple (VM) runs Claude sessions in the VM with the config in `~/.config/maple-vm`. Maple (H) runs them on this machine with the config in `~/.config/maple`. Both start Maple through your login shell, so Maple gets the PATH from your shell config each launch. Sessions in the VM get the VM's PATH.

Only one Maple runs per config dir: opening a second one, from the launcher or `make run`, focuses the open window.

## Trying a branch

To test a card's branch, run `make try` in its worktree. It copies this machine's Maple config into `.maple-try/` in the worktree and keeps that copy's tabs, sessions, and settings there, so closing it never touches your main Maple's sessions. When it closes, `make try` stops the sessions it started; its tabs resume them the next time you run it. `make try` ends on its own, stopping its sessions, once the branch's PR merges or closes, once the worktree is removed, or after 24 hours (`try_max`, in seconds). Like `make run`, it needs a display, so it does not run in the Claude sandbox.

When you are done with the branch, close the window and run `make try-clean`. It stops anything `make try` left running in this worktree and deletes `.maple-try/`.

It uses your real Jira projects, so give every made-up test card the `test-card` label and a `[TEST]` summary prefix.

`make try` and `make run` check for `/etc/xena/vm`, a file only the Xena VM has, to tell which of the two machines they are on.

### In the VM

The VM build does not install everything Maple needs yet. As root in the VM, install `make`, `g++`, and `python3`, and load `resources/apparmor/maple` with `@HOME@` set to `/home/dev`, so Electron's sandbox can start. A rebuilt VM needs both again. The first build also downloads Electron, so Xena asks on the desktop whether to allow `www.electronjs.org` and `artifacts.electronjs.org`.

Run `make try` in a worktree in the VM, then open the viewer from the desktop:

```bash
xena display
```

Maple shows on the VM's virtual display, `:1`, unless `DISPLAY` is already set, and runs its sessions right there in the VM.

The VM's config lives at `/home/dev/.config/maple/config.json`, and its project paths point under `/home/dev/Documents/code`. A fresh or rebuilt VM does not have this file. Create it once from the desktop, by merging your VM config onto its base and leaving out `base` and `remote`:

```bash
config=$(jq -s '.[0] + .[1] | del(.base, .remote)' ~/.config/maple/config.json ~/.config/maple-vm/config.json) && printf '%s\n' "$config" | ssh \
    -F ~/.config/xena/ssh_config \
    xena-dev \
    'mkdir -p ~/.config/maple && set -C && cat > ~/.config/maple/config.json'
```

The command refuses to replace a config already in the VM. Leave `remote` out: with it, Maple connects over SSH even when it already runs in the VM.

Some parts do not work yet when Maple runs in the VM: tab status (working, waiting, done) and the start queue's limits that count working tabs, and vault notes, because the VM has no vault folder.

The clipboard does not cross the viewer. You cannot try approving or merging in the VM, because its tokens cannot approve or merge; tests cover those flows with fakes.

### On the desktop

`make try` copies the desktop config from `~/.config/maple/config.json` and runs its sessions on this machine, outside the VM. Branches belong in the VM: XENA-228 will retire this as a normal path and keep it only for emergencies.

To run the branch's sessions in the VM instead, pass the VM config, which needs its `base` key (see below):

```bash
make try \
    try_config_src=$HOME/.config/maple-vm/config.json \
    try_env=
```

Those sessions share the VM's tmux server, so neither `make try` nor `make try-clean` stops them: close their tabs before you close the window.

`~/.config/maple-vm/config.json` holds only what differs for the VM and takes the rest from the desktop config, so both list the same projects:

```json
{
  "base": "~/.config/maple/config.json",
  "remote": { "host": "…", "user": "dev", "keyPath": "…", "knownHostsPath": "~/.config/xena/known_hosts" }
}
```

Each top-level key in the VM config replaces the same key in the base whole, so `remote` and any other VM-only key go there. A base cannot name its own base. With `remote` set, `worktreesDir` and each `plannerDir` that start with `~/` resolve to the VM home, `/home/<user>`, while the `remote` paths stay on the desktop home.

The SSH master socket lives in `$XDG_RUNTIME_DIR`, so its path stays inside the 108-byte Unix socket limit and the try build shares the connection a running VM Maple already holds, with no extra YubiKey touch, once that VM Maple is installed from a build with this socket path. An older installed VM Maple keeps its socket in its config dir, so the try build asks for one more touch and takes over the VM's vault socket; when the try build's connection closes, the installed Maple's sessions lose the vault until it restarts, so quit the installed VM Maple before `make try` until it is updated.

## Vibe

`make vibe` fetches `origin/vibe` into `~/Documents/code/wts/maple-vibe`, builds it, and opens it the way the Maple (H) launcher does: with the config in `~/.config/maple` and its sessions on this machine, so it shows your usual tabs and sessions. Quit Maple (H) first: vibe and the installed Maple share that config dir, and only one Maple runs per config dir.

The installed Maple is untouched. Vibe runs the vibe worktree's own Electron on its build, with no packaging step, and About shows the vibe commit. Dependencies reinstall only when `package-lock.json` changed, so later runs start sooner.

Vibe runs unreviewed code on the desktop, outside the VM. Vibe's commits come from Claude sessions that never went through a card or review, and `make vibe` runs vibe's own Makefile, npm scripts, and Maple with your desktop's files, Jira and GitHub credentials, and SSH agent. That stays true until vibe moves into the VM. Nobody commits in `~/Documents/code/wts/maple-vibe`: each run resets it to `origin/vibe` and drops any edits there.

Maple calls `make vibe-build` itself to fetch and build vibe before it restarts into it.

Override the defaults on the command line:

```bash
make vibe \
    vibe_branch=<branch> \
    vibe_dir=<path> \
    vibe_config_dir=<path>
```

To open vibe the way Maple (VM) does, pass `vibe_config_dir=$HOME/.config/maple-vm vibe_env=`.

### Release and vibe

The menu at the right end of the tab bar shows which Maple is running: `Release <version>`, or a yellow `Vibe · <commit>`. Pick the other one to switch. Picking Vibemode builds vibe with `make vibe-build`, then Maple closes and reopens as vibe with the same tabs; if the build fails, the release keeps running and shows the error. Picking Release reopens the installed release without building anything. Sessions keep running in tmux and come back after the switch. Vibe marks the window with a yellow stripe across the top and a yellow bar at the bottom that says vibe runs unreviewed code.

Maple remembers the choice in `state.json`. When the release starts and the saved choice is vibe, it reopens straight into the last vibe build without rebuilding. If vibe won't start, right-click the Maple (H) launcher and choose Open Release: it starts the release with `--release`, which skips that redirect and saves Release as the choice, so the launcher opens the release until you pick Vibemode again.

Vibe builds in `maple-vibe` under the config's `worktreesDir`, and Maple passes that folder to `make vibe-build` as `vibe_dir`. In 1.0, Vibe is only offered in Maple (H); Maple (VM) shows it greyed out with the reason.

Vibe and the release share `state.json`, a known risk for now. If vibe adds a state field, the release drops it the next time it saves. If vibe raises the state format version, the release opens with no tabs until you switch back to vibe.

## Tests

- **Unit** (`make test-unit`): Vitest tests next to the code in `src/`. They mock the outside world: recorded Jira and GitHub JSON in `test/fixtures/`, a fake `node-pty`, and git repos built in a temp dir. Fast and free; `make pre-pr` runs them.
- **E2E** (`test/e2e/`, `make test-e2e`): builds Maple and drives the real Electron window with Playwright. Everything outside Maple is fake except, in the VM tests, `sshd` and `tmux`: a local Jira server serving the recorded JSON, a stub `claude` that echoes its arguments, a stub `xena` that answers `xena status`, and a temp config dir. They check that the main process, IPC, and renderer work together. They need a display and tmux. The VM tests (`test/e2e/vm.spec.ts`) run Maple's real SSH runner against an `sshd` the test starts on 127.0.0.1:22. They need openssh-server at `/usr/sbin/sshd` and `sysctl net.ipv4.ip_unprivileged_port_start=22` so a non-root `sshd` can use port 22. They run only when `MAPLE_E2E_VM=1`, which CI sets, because the far side is the user's real home and Maple writes there.
- **Live** (`test/live/`, `make test-live`): call Maple's Jira, GitHub, preflight, and session code against the real Jira, `gh`, and `claude`, using your credentials. They check that the outside world still matches the fixtures and fakes the other tests rely on. They cost money and can break when real data changes.

CI runs unit and e2e on every PR. Live tests run only by hand. The Claude sandbox can run only `make pre-pr`.

## Config

Maple reads `config.json` from `MAPLE_CONFIG_DIR` (default `~/.config/maple`). `~` expands to your home directory. Maple refuses a config from a newer Maple.

File > Settings… (Ctrl+,) edits the general, card-starting, storage, card button, dictation, and VM connection settings in a dialog. Save checks the values, keeps the old file as `config.json.bak`, and reloads. Any save that changes `remote`, `transcribers`, or `base` first asks for your password and then for a YubiKey touch, so it needs Xena installed with its `touch-check` secret saved (`xena secrets put touch-check`).

The same dialog edits Anchorhold's vaults, recall, and index and search settings. Maple reads and saves them through the `anchorhold` command, so Anchorhold checks the values and writes its own config file. Adding a vault, changing a vault's folder, sharing a vault, moving the index file, or turning recall on first asks for your password and then for a YubiKey touch, like the risky Maple settings above. After a save Maple refreshes the vault list, and when Anchorhold needs a re-index Maple runs it in the background.

When Xena is installed, the dialog also shows the Xena versions here and in the VM, updates, starts, and stops the VM, and edits Xena's audit, backup, key reminder, and GitHub App settings. Maple reads and saves them through the `xena` command, so Xena checks the values and keeps the old file with `.bak` added. A read-only Xena VM setup section shows the installed VM values, when a change to each applies, and the websites the VM, the token service, and your "always" answers allow; these change only through a reviewed Xena pull request and `make install`. After a VM update, Restart idle sessions, in the Xena VM section and in the update notice, restarts every open session that is not working or waiting on you, so it picks up the new Claude Code and resumes its conversation. Updating the VM asks for your password, starting it asks for a YubiKey touch, changing the script that files key reminders asks for your password and then a YubiKey touch, and saving the GitHub App settings asks for YubiKey touches.

File > Projects…, or Manage projects… at the end of the project menu, lists your projects and adds or removes one. Each change saves to `config.json` at once, with the same checks and backup as Settings. Removing a project only takes it out of `projects`; its repo, worktrees, and Jira space stay. Its queued cards leave the start queue, its tabs close, and their Claude sessions stop. In a config with a `base`, the first change saves the full list there, and later changes to the base's projects no longer show.

```json
{
  "version": 1,
  "worktreesDir": "~/Documents/code/wts",
  "notifications": true,
  "backgroundWaitMinutes": 10,
  "limitRetryMinutes": 15,
  "limitGiveUpHours": 3,
  "eventKeepDays": 365,
  "eventMaxMegabytes": 200,
  "stateBackups": 3,
  "startAtOnce": 4,
  "startGapSeconds": 90,
  "maxWorking": 8,
  "maxLoadPerCore": 0.8,
  "minFreeMegabytes": 2048,
  "projects": [
    {
      "name": "Maple",
      "jiraKey": "MPL",
      "jiraBoardId": 1,
      "plannerDir": "~/Documents/code/maple",
      "repo": "tahardi/maple"
    }
  ]
}
```

When a session stops on a usage limit, Maple types `continue` into it a minute after the reset time the limit message gives, waiting at least `limitRetryMinutes` (default 15) and at most 5 hours. When the message gives no reset time, Maple retries every `limitRetryMinutes` and gives up after `limitGiveUpHours` (default 3) of retries; the session keeps its orange dot until you prompt it.

`eventKeepDays` and `eventMaxMegabytes` limit how much event history Maple keeps. On startup Maple deletes older days past these limits, and asks first if today's log would be deleted.

`startAtOnce`, `startGapSeconds`, `maxWorking`, `maxLoadPerCore`, and `minFreeMegabytes` limit how many cards Maple runs. Every Start joins one start queue shared by all projects. Maple starts the next queued card only while fewer than `maxWorking` tabs are working, the 1-minute load average is under `maxLoadPerCore` times the number of CPU cores, and at least `minFreeMegabytes` of memory is free. When nothing is waiting and fewer than `startAtOnce` tabs are working, a Start begins right away. Past `startAtOnce`, and for every card that had to wait in the queue for any reason, Maple starts the next card no sooner than `startGapSeconds` seconds (default 90) after the last start, so each new session's load shows up before the next one. Maple still re-checks CPU and memory every 15 seconds. Queued tiles and backlog rows show their place, a pill in the sprint header lists the waiting cards, and the queue is saved in `state.json`.

`repo` is the project's GitHub repository as `owner/name`. Maple runs each `gh` call for the project's PRs on the desktop, against `repo` or the `otherRepos` entry that has the card's PR. The review diff and the merge read from GitHub, and the worktree supplies only the branch name, so they never depend on the contents of a local checkout.

`direction` is optional and holds where the project is heading, up to 4000 characters. Home's planner saves it when you click Plan, write a direction, and send it. The project must be listed in this config file itself, not only in its `base`.

`otherRepos` is optional and lists more `owner/name` repos the project's cards may open PRs in. Maple looks for a worktree's PR only in the GitHub repo its `origin` remote points at, even when that repo is not listed. A worktree with no GitHub `origin` uses the repo its folder name matches, else the first repo in `[repo, ...otherRepos]` that has a PR for the card's branch.

Maple has no vault setting of its own. It reads the vaults from `anchorhold status --json` on the desktop, even when Maple runs in the VM, at launch, on each config reload, and again after a failed read, so a vault added to Anchorhold outside Maple's settings shows after a config reload or a restart. The Vaults tab and each card tab's Vault view show every vault as a top-level folder, and new notes with no folder picked go in Anchorhold's default save vault. Vault sessions on the desktop start in that vault. When `anchorhold` is not installed or not on Maple's PATH, Maple still starts, the vault views say so, and a desktop vault session fails to start with that reason. Notes the card's Claude session wrote show as changed in the vault they went to, whether Claude saved them by editing the file or through Anchorhold's MCP server or plugin. Shared vaults carry a Shared label, and vaults Anchorhold sets to `recall = false`, whose notes Claude reads only when asked, carry a No recall label.

Maple saves open tabs in `state.json` in `MAPLE_CONFIG_DIR`. At each launch, if `state.json` changed since the last backup, Maple copies it to `state.json.1` and moves older copies up, keeping `stateBackups` copies (default 3) with the newest in `state.json.1`. A `state.json` Maple cannot read moves to `state.json.corrupt`, and the banner names the newest backup. To restore, quit Maple, copy a backup over `state.json`, and start Maple again.

`remote` is required, because Maple runs Claude sessions and terminal tabs only in the VM; a config without it refuses to load. Setting `MAPLE_LOCAL_RUNNER=1` lets Maple load a config without `remote` and run sessions on the machine it runs on, which the unit tests and most end-to-end tests use, as does Maple when it runs inside the VM itself. Maple connects to the Xena VM over one SSH master connection when it starts, and asks you to touch your YubiKey once:

```json
{
  "remote": {
    "host": "192.168.150.10",
    "user": "dev",
    "keyPath": "~/.ssh/id_ed25519_sk",
    "knownHostsPath": "~/.config/xena/known_hosts",
    "vaultSocket": "~/.local/state/xena/vault.sock"
  }
}
```

With `remote` set, `worktreesDir` and every `plannerDir` are paths inside the VM: absolute, or `~/` paths that resolve to the VM home, `/home/<user>`. The `remote` and `transcribers` paths stay on the desktop home, because Maple transcribes on the desktop. A config may name another config file in `base`; it then takes every top-level key it leaves out from that file, as "Trying a branch" describes for the VM config. `knownHostsPath` is the VM host key Xena pinned when it built the VM, at `~/.config/xena/known_hosts`; Maple accepts no other file and refuses any other key. `vaultSocket` is the desktop vault gateway socket that Maple forwards into the VM, and Maple accepts only `~/.local/state/xena/vault.sock`; leave it out to skip the forward. Changing `remote` needs a Maple restart.

### Dictation

`transcribers` is optional and lists the speech-to-text tools Maple can dictate with. The only kind today is
`whisper-cli`, which runs [whisper.cpp](https://github.com/ggml-org/whisper.cpp) on the desktop, so audio never leaves
the machine:

```json
{
  "transcribers": [
    {
      "name": "Whisper large",
      "kind": "whisper-cli",
      "command": "~/whisper.cpp/build/bin/whisper-cli",
      "model": "~/whisper.cpp/models/ggml-large-v3-turbo.bin",
      "ffmpeg": "ffmpeg",
      "timeoutSeconds": 120
    }
  ]
}
```

`ffmpeg` defaults to `ffmpeg` on the `PATH`, and `timeoutSeconds` to 120 for each step. Names must be unique.

To dictate, click Dictate on a Claude pane or double-tap Ctrl, then speak. The pane's outline pulses red while Maple
listens. Click Stop dictation or double-tap Ctrl again to stop, and the outline pulses blue while Maple transcribes.
Esc or Cancel throws the recording away, and so does switching to another tab while Maple listens. While Home's
direction box or new card form is open, the words go into it instead of the session, even if the session has ended.
Closing the box before the words arrive throws them away.

Edit > Dictation picks the transcriber, and its Send automatically checkbox (on by default) decides whether Maple
also presses Enter after typing the text into the session's prompt. Maple saves both in `state.json`. Maple writes each
recording to a private temp folder and deletes it once transcribing ends, whether or not it worked. The event log
records each dictated prompt like a typed one, with its tab and length but never the audio or the words. Words
dictated into one of Home's boxes are not recorded.

## Status

Maple is a personal proof of concept and is under active development. Expect breaking changes between versions.

## Security Model

Maple runs Claude sessions with permissions skipped and holds a Jira token, so it treats Jira text, PR bodies, file contents, and terminal output as untrusted:

- The renderer is sandboxed and isolated, has a strict Content-Security-Policy, and may not navigate away from the app. Links open in the browser, and only `http` and `https` links.
- The renderer gets clipboard access and the microphone for dictation, audio only. Every other permission, such as notifications, camera, or location, is denied.
- Untrusted text renders as text. A lint rule rejects `innerHTML` and `dangerouslySetInnerHTML`. Review drafts always show as plain text, never as Markdown.
- The main process checks every IPC argument, reads files only inside a tab's worktree, and never returns the Jira token.
- `git` and `gh` run with argument arrays, never through a shell. Commands for the VM, `claude` included, are shell-quoted argument by argument before ssh sends them.
- Claude hooks append to an events file Maple follows through the runner; Maple validates every line and drops oversized ones.
- Terminal clipboard writes (OSC 52) from the VM reach the desktop clipboard. Clipboard reads are never answered.
- Markdown from outside Maple, such as cards and PR comments, renders with no raw HTML, and its code blocks are drawn as escaped HTML by Monaco's colorizer.
- The main process does not check which frame sent an IPC call.
- SSH pins the host key, ignores ssh config, turns off agent and X11 forwarding, and caps each command's output size and time. Terminal streams have no such cap, and any desktop process running as Taylor can reuse the open SSH connection.
- git in the VM runs with fsmonitor off, repo filters blanked, and lazy fetching off, and worktree paths are checked with `realpath`.
- Review checks out only a plain-named branch of the project's own repos, never a fork, and runs no git hooks.
- Open in Obsidian passes only Markdown notes inside the vault, with symlinks resolved.
- CI runs with a read-only token, and every action is pinned to a commit that Dependabot keeps current. `main` needs a PR and passing checks, but no approval.
- Known gaps: under the local-runner switch, Claude's Write and Edit tools are outside the Bash sandbox, and the hooks events file has no rate limit (XENA-187).
- With `remote` set, Maple runs `xena status --json` on the desktop every 30 seconds and shows a red notice when Xena reports a cut network, a service that is down, an open alert, a guardrail run that failed, is more than three days old, or never ran, an audit that is more than three days old or never ran, or audit drift. The same check says when the VM is out of date, and a bar then offers Update VM, or gives the command when the VM needs a rebuild. Every 15 minutes Maple runs `xena version --json` and says when a newer Xena release is out.

## Live Tests

`make test-live` runs a real `claude` session through the local runner, runs `claude` with Maple's hooks file, fetches the MPL board from Jira, looks up a merged PR with `gh`, and runs preflight, which checks that Claude trusts `~/Documents/code/maple`. It needs `claude` logged in, `gh` logged in, Jira credentials at `MAPLE_JIRA_ENV` (default `~/.config/jira/env`), and this repo cloned at `~/Documents/code/maple`. A run costs a few cents. Run it after upgrading `claude` or `gh`, or when Jira or GitHub responses change. It never runs in CI or `make pre-pr`, only in `make test-live` and `make test-all`. Permission-prompt notifications are not covered, because print mode with permissions skipped never asks for permission.
