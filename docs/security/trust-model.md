# Trust Model

Maple is a desktop app that runs Jira cards with Claude sessions. Taylor is its only user, on their own machine.

## Principles

- `public-design`: the code, this model, and past findings are public, so every control must hold even when an
  attacker knows it.

## Assets

- `desktop`: Taylor's machine and home folder, where Maple and gh run unsandboxed. git runs there only under the
  local-runner switch. Losing it means full control of Taylor's account.
- `jira-token`: the Jira user token in the shared env file, used only by Maple's desktop Jira client. If it leaks,
  someone could read and change every card Taylor can reach.
- `github-access`: the gh login Maple uses to merge, and the long-lived GitHub token sessions hold for all repos. If
  misused, any repo's code, workflows, webhooks, and secrets can change.
- `main-code`: what lands on `main`, which Taylor later builds and runs. A backdoor there runs on the desktop.
- `claude-account`: Taylor's Claude login, settings, memory, skills, and spending. Misuse means a runaway bill or
  poisoned instructions for later sessions.
- `vault`: the Obsidian vault, which card sessions can write. Notes could leak or change.
- `findings`: each card's security findings in the VM, Taylor's decisions record on the desktop, and the copy of that record Maple pushes into the VM. Forged entries hide real risks.
- `logs`: the main log, the event log, and bug report log tails. They should hold nothing sensitive; a slip leaks into
  Jira.
- `vm-ssh-key`: the YubiKey-backed SSH key and the pinned VM host key file. If misused, someone could run commands in
  the VM, or Maple could trust a fake VM.

## Who Might Attack

The main threat is a well-meaning Claude session that does harm it does not recognize.

- `misled-session`: a Claude session steered by text it reads, a malicious skill or plugin, or code it runs. It reaches
  the sessions, hook server, config dir, vault, Claude config, main process, shell terminals, Jira and GitHub, the
  app window (through text Maple shows), CI (through workflow changes), the Xena VM, Xena status (through the VM
  checks it can affect), Obsidian (through the notes and link handlers it can write), and the baseline report
  (through the VM transcripts it reads).
- `public-reader`: anyone who reads the public code and findings to plan an attack, opens fork PRs, or comments on
  Taylor's PRs. It reaches CI, the app window, and sessions; Maple ignores fork PRs but shows every author's review
  comments, and sessions read them.
- `collaborator`: someone Taylor gave write access to a project repo, or whoever took over their account. Clicking
  Review checks out their PR branch in the VM, so they reach sessions, the hook server, the main process, the app
  window, the shell terminals, Jira and GitHub (through the VM's credentials), CI, and the Xena VM.
- `malicious-dependency`: a bad npm package or GitHub Action. It reaches CI, sessions, and the shipped app.

## Trust Boundaries

Maple has fifteen parts:

- `renderer`: the sandboxed app window.
- `main-process`: the Node process that runs git, gh, the Jira client, the pollers, and IPC handlers.
- `hook-server`: the `jq` hook commands Claude runs, which append one line per event to the hooks events file any VM program can write, and the code that follows that file over SSH, or locally under the local-runner switch.
- `sessions`: Claude sessions in tmux on the Xena VM, reached through `ssh -t`, with permissions skipped under the VM's
  managed settings.
- `shell-terminals`: plain bash login shells in a card tab that Taylor drives, run in the Xena VM.
- `local-runner`: the `MAPLE_LOCAL_RUNNER=1` switch, which runs sessions and shells on the machine Maple runs on, for
  the e2e tests and for Maple inside the VM.
- `config-dir`: Maple's config, state, logs, events, findings, and snapshots.
- `vault`: the Obsidian vault folder.
- `claude-config`: the global `~/.claude`, symlinked to the dotclaude repo.
- `outside-services`: Jira and GitHub, reached as Taylor.
- `ci`: GitHub Actions on every PR and push to `main`.
- `xena-vm`: the Xena VM, reached over one SSH master connection whose control socket is in Taylor's XDG runtime dir.
- `vault-gateway`: the desktop vault gateway socket, forwarded into the VM at `~/.xena/vault.sock`.
- `obsidian`: Obsidian, or whatever app is registered for `obsidian://` links, which Maple asks to open vault notes.
- `xena-status`: the desktop `xena` CLI, which Maple runs as `xena status --json` every 30 seconds when `remote` is set,
  and whose reasons the window shows as a red notice.
- `baseline-report`: the baseline report script Taylor runs by hand on the desktop, which reads Claude transcripts from
  the desktop and, when `remote` is set, from the VM over Maple's SSH options and control socket.

The boundaries between them:

- `renderer-to-main`: IPC calls from the window. Every argument gets a schema check, and the window is sandboxed with a
  strict CSP. The sender frame is not checked.
- `main-to-renderer`: outside text such as cards, PR comments, files, and terminal output. It renders as text, except
  code blocks, which Monaco's colorizer draws as escaped HTML. Links open in the browser.
- `main-to-sessions`: Maple starts Claude in the VM over `ssh -t` with permissions skipped. The tab id, the VM findings dir, and the hooks events file path cross, as tmux arguments; the ssh pty gets an empty environment, so no desktop token, socket, or settings file reaches the session. The hooks events file path is fixed by Maple and pinned again in the managed or desktop hooks settings. Maple also writes three files into the VM for sessions to read: each card's findings file in `~/.local/state/maple/findings`, a copy of Taylor's decisions record, with his decisions, reasons, and severity overrides, in `~/.local/state/maple/decisions`, and a posted card's emptied review drafts file, which keeps the reviewed commit, in `~/.local/state/maple/findings/reviews`. All three are written atomically through the runner by one shell command that takes the text on stdin, and the card key is checked against a pattern before any path is built. All three sit in the VM user's home, so every session can read every card's findings and Taylor's decisions on them. When Maple cannot create a worktree a card names, the session's first prompt also carries that worktree's path and git's error, both shell-quoted. Only the error is joined to one line with control characters removed and cut to its last 500 characters; the path is card text, checked for its folder, repo name, and card key. It cannot hold spaces or line breaks, but it can hold other control characters and be any length. The error can quote text a remote server or a repo's git config chose, and the session reads it in its prompt. When Taylor clicks Review on a collaborator's card, Maple checks out their PR branch in a VM worktree and a session reads that code. Only a branch of the project's own repos with a plain name is checked out, never a fork, and no git hooks run. Maple never auto-syncs or merges from a review tab, approves from one only when Taylor clicks Approve and confirms, and shows none of the action buttons from config there. A card tab that finds its card's review checkout becomes a review tab, however it was opened. Closing the tab removes the checkout, unless it holds work that is not on the PR, the removal fails, or Maple had not found the checkout yet. Only the `/card` skill's instructions stop the review session from running the branch's code or pushing to it (MPL-536), and Make try in a review tab runs that code in the VM once Taylor confirms a warning.
- `sessions-to-hook-server`: one JSON line per hook event, appended to the hooks events file. Any VM process can write it, so lines over 64 KB are dropped while reading, every line is validated with length caps on each text field, and events for tabs that are not open are dropped before they are logged or handled. Events carry no commands. Any VM program can write the file at any rate, and events for an open tab are not rate-limited (XENA-187).
- `sessions-to-main-files`: worktrees, git config, findings, review drafts, and notes Maple reads. git runs in the VM through the runner with fsmonitor off, repo filters blanked, and lazy fetching off, so a worktree marked as a partial clone can never make git fetch through its own remote or ssh command (git older than 2.42 ignores this), and worktree paths are checked with realpath in the VM. Findings files are read through the runner by one VM command that opens the file once and refuses anything but a regular file under 2 MB, and are shown as text. Review drafts files are read the same way, refused whole when over a limit, with a path outside the repo, or naming another card, and shown as plain text. When Taylor clicks Approve or Request changes in a review tab and confirms, Maple reads the file again and posts it to GitHub as one review by Taylor, only when the drafts are exactly the ones the window held at the confirm and the PR is still at the commit they name, and then empties the file's summary and comments. The confirm shows the summary and only the number of comments, so a comment on a file Taylor never opened is posted unseen. Taylor's decisions record is written and read by the desktop only, so a session cannot change what Maple shows or acts on, and decisions a session writes into a findings file are ignored. A copy of the record, with Taylor's reasons, is pushed into the VM for sessions to read; it sits in the `dev` user's home, so any session can forge it, and the /card skill trusts it for Apply decisions and its count of findings that need Taylor. Once a finding is handed over, a session's applied mark is taken from the findings file. Any session can still write any card's findings or review drafts. A worktree's GitHub `origin` remote picks which repo the card tab's PR and merge come from, even one not in the project config.
- `sessions-to-host-files`: Claude's Write and Edit tools are not covered by the Bash sandbox. They can write anywhere
  Taylor can except a short deny list, including the installed app, shell startup files, and Claude config.
- `main-to-outside`: Jira and gh calls as Taylor, with timeouts, argument arrays, fork PRs ignored, and merges and
  reviews pinned to the head commit.
- `vm-to-desktop`: command output, file reads, and log lines from the VM, including the hooks events file, the raw terminal streams of sessions and shells, escape codes included, which reach the app window, clipboard text sent in OSC 52 codes inside those streams, VM requests through the forwarded vault socket, and VM transcripts, file names, and error text read by the baseline report. SSH pins the host key, ignores ssh config, turns off agent and X11 forwarding, quotes every argument, sends environment values outside the command line, and limits command output size and time. Maple treats VM output as untrusted. Terminal streams are drawn only as terminal text, with no link add-on, clipboard reads are never answered, and planner output is only scanned for card keys, but the streams have no size or time limit. Clipboard writes from the VM reach the desktop clipboard unchecked at any time, not only after Taylor selects text. Only the gateway checks vault requests. Any desktop process running as Taylor can reuse the open SSH connection without a touch. The baseline report keeps only card keys and numbers from VM transcripts and replaces control characters in VM text it prints, but cannot tell forged dollar figures from real ones.
- `main-to-obsidian`: Open in Obsidian hands one `obsidian://open` link to the desktop's link handler. Only Markdown
  notes inside the vault get through, with symlinks resolved and broken links refused, and the path is encoded.
  Whatever app is registered for those links runs, and Obsidian opens notes sessions wrote with its plugins active.
- `github-to-ci`: PRs trigger CI with a read-only token, and every action is pinned to a commit that Dependabot keeps
  current. `main` needs a PR and passing checks but no approval; audit and package are not required.

## What We Trust

Any part that runs Claude can be misled, so its trust is a best effort and its limits carry the weight.

- `renderer`: trusted with drawing outside text and Markdown, with no raw HTML, passing Taylor's clicks and keystrokes
  on, putting text a terminal sends in a clipboard code on the desktop clipboard, and pasting the desktop clipboard into
  a terminal on Ctrl+Shift+V. Limited by the window sandbox, a strict CSP, the schema check on every IPC call, and file
  access only inside the worktree or the vault. The main process does not check which frame sent a call.
- `main-process`: trusted with Taylor's gh login and Jira token, merging PRs, posting reviews, starting
  sessions, findings and decisions, emptying review drafts, and the VM's SSH connection. Nothing limits it; it is the
  trusted base.
- `hook-server`: trusted with passing session events to the main process. Limited by the events file path the managed or desktop hooks settings pin, dropped oversized lines, validation of every line with each text field length-capped and the session id held to the UUID pattern, events for tabs that are not open dropped before logging, junk lines counted once a minute without their text, and events that carry no commands. There is no rate limit yet (XENA-187).
- `sessions`: trusted with a best-effort try at the card's task and the credentials Xena installs in the VM, and not with an honest report on its own work. Limited by the VM: they run as the VM's dev user with no desktop variable or token, receive their tab id, the VM findings dir, and the hooks events file path as tmux arguments, and get hooks and sandbox from the VM's managed settings. They also read the card's findings file and the copy of Taylor's decisions record that Maple writes into the VM user's home, so what the desktop pushes there is theirs to read and to overwrite. Under the local-runner switch they run outside the VM, with none of these limits.
- `shell-terminals`: trusted with whatever Taylor types, as the VM's dev user. Limited by the VM and an empty
  environment.
- `local-runner`: trusted with running sessions and shells locally when nothing else is possible. Limited only by
  being set by hand. With no remote block, sessions start with permissions skipped and with Maple's hooks file, which
  forces the Bash sandbox and adds Maple's findings folder to the paths it may write.
- `config-dir`: trusted with Maple's settings, state, logs, findings, decisions, and the SSH control socket only when `XDG_RUNTIME_DIR` is unset. Limited only by file permissions, the schema checks the main process runs on what it reads back, and a size cap on findings files; any session can write it.
- `vault`: trusted with Taylor's notes. Limited by notes drawn as Markdown with no raw HTML, and access only inside
  the vault; any session can change any note.
- `claude-config`: trusted with the skills, hooks, settings, and memory every session follows. Limited by Maple's
  settings file forcing the sandbox on. Sessions can edit it and Maple's settings file directly, and since it is the
  dotclaude working copy, edits apply with no review.
- `outside-services`: trusted with cards, code, PRs, and the checks that guard `main`. On Maple's repo, limited by
  branch rules that need a PR and passing checks, but no approval. Limits on Jira and Taylor's other repos are
  unknown.
- `ci`: trusted with running the checks on every PR. Limited by a read-only token, no `pull_request_target`, and
  actions pinned to commits.
- `xena-vm`: trusted with running Xena's work and sending back output and terminal streams, which can set the desktop
  clipboard. Limited by a pinned host key, no forwarding of the agent or X11, size and time limits on commands, Maple
  treating its output as untrusted, and clipboard reads never being answered. The terminal streams have no size or time
  limit, and any program in the VM can replace the desktop clipboard at any time.
- `vault-gateway`: trusted with deciding which vault requests from the VM to allow. Its limits are unknown; they live
  in Xena.
- `xena-status`: trusted with telling Maple whether Xena's network cut, services, alerts, guardrail runs, and audit look
  healthy, as short reason lines. Limited by running with no shell, a 20 second timeout, an output cap, a strict schema
  check that keeps only built reason lines, its stderr going to the log only, and text-only drawing. It is found
  through PATH, and anything that can change Xena's state files can make it report green.
- `obsidian`: trusted with opening one vault note when Taylor asks. Limited to Markdown notes inside the vault, but
  whatever app owns `obsidian://` links runs with its plugins.
- `baseline-report`: trusted with turning transcripts into per-card dollar totals in a table Taylor reads, using the VM
  key only as a path passed to ssh. Limited by treating VM transcripts as untrusted: only card keys and numbers reach
  the table, VM file names are quoted and only sent back to the VM, control characters in VM text are replaced
  before printing, and the remote host, user, and pinned host key file are checked with the same rules as Maple's
  config. Any program in the VM can forge or inflate any card's dollar figure, and each ssh read buffers up
  to 256 MB.

## Users and Access

- `taylor`: the owner, who can do everything. Access is the desktop login, gh as repo owner, the Jira user token, and
  the Claude login.
- `claude-session`: every session Maple starts, acting for Taylor in the VM with the credentials Xena installs there.
  It cannot change rulesets.

## Build, Deploy, and Monitor

Sessions run `make pre-pr` in the sandbox. `make` installs with `npm ci --ignore-scripts`, so no package's install
script runs, and then runs only Maple's own `postinstall`, which downloads Electron, downloads its headers and checks
them against the checksums Electron publishes on the same host, and rebuilds `node-pty`, whose native build steps
still run. GitHub Actions runs format, lint, typecheck, tests, audit, package, and
e2e on every PR. Taylor runs `make install` from the main checkout after a pull; the build is unsigned and nothing
checks its commit. `make try` runs unreviewed branch code on the desktop. Monitoring is the scrubbed main log, the
event log, state backups, the Findings tab, and bug reports, with no alerts. The Security Pass reads this model from
the PR's base commit, so a PR cannot loosen its own review, and raises every edit to it as a finding for Taylor.

## Accepted Risks

Design risks accepted until Xena moves sessions into a VM:

- `sessions-to-host-files`: sessions can write anywhere Taylor can through the Write and Edit tools.
- `github-to-ci`: `main` needs no approval, so only the `/card` skill and Maple's Approve button stop a session merging
  its own PR.
- `deployed`: `make try` runs unreviewed code on the desktop, and nothing checks which commit the installed app came
  from.

Risks accepted from findings:

- Forced sandbox can still be widened by a worktree's own Claude settings or by editing the shared hooks file (MPL-392 F1): We only have to live with this shortcoming until we have Xena in-place to sandbox Claude
- A decided finding's likelihood, attacker, or recommendation can change while Taylor's decision stays (MPL-419 F1): Those fields are known to not be trusted. We fingerprint what we can control
- Sessions can write Maple's decisions record directly and give it a matching fingerprint (MPL-419 F3): This is the known gap, accepted until Xena, that lets sessions write anywhere Taylor can. The fingerprint method is public and has no secret, so only moving sessions into the VM closes it.
- With the local escape hatch on, Claude sessions run on the desktop with permissions skipped and no forced sandbox (XENA-39 F1): This is only used for testing. You explicitly have to set the flag. Normal Maple runs do not do this
- Desktop vault sessions now start in the vault, so they load Claude settings any session can plant there (MPL-471 F1): This only applies with the hand-set local switch, and card sessions there already start in folders sessions can write. It is the same gap as the accepted settings-merge finding, until Xena.
- Forged Stop events for a real tab make the desktop call Jira and GitHub every time, with no limit (XENA-41 F7): Already tracked as XENA-187; worst case is rate limiting on Taylor's accounts, not data loss.

## Severity Overrides

None yet.
