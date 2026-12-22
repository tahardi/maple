# Maple

Read `ARCHITECTURE.md` for how the parts fit together and the words we use for them.

Personal agentic IDE for running Jira cards with Claude. Electron main process, React renderer, TypeScript throughout.

## General

- Never add code comments unless the card asks for one - the code and the card are the documentation.
- Keep lines at 120 characters or less - Prettier enforces it with `.prettierrc`.
- One component, hook, or module per file - small focused files are easier to review.
- Group files by topic in folders: `src/main/<topic>/`, `src/renderer/src/<area>/<topic>/`, `src/shared/<topic>/` - put a new file next to what it works with, and start a new folder once a topic has more than one file.
- Keep about 8 files in a folder, counting a file's test and stylesheet with it, then split it into topic subfolders - a target, not a limit; a short folder is quick to scan.
- One type per file; a small helper type used only by that type may stay with it - you find a type by its file name.
- Name each file after its main export: `PascalCase.tsx` for components, `PascalCase.ts` for classes, `camelCase.ts` for everything else - the name tells you what the file holds.
- Error messages are present tense and start with an "-ing" verb, like `reading config: x` - they read as a trail.
- Turn a caught error into text with `errorText` from `src/shared/errors/` - one helper, so messages read the same everywhere.
- Pin dependencies exactly with `npm install --save-exact --ignore-scripts`, then `npm run postinstall` when a native module changed - builds stay reproducible and third-party install scripts never run.
- Set up a worktree's dependencies with `make` (any target installs them), never `npm ci` or `npm install` by hand - the Makefile skips third-party install scripts and runs Maple's checked `postinstall`.
- Jira status names are exactly `To Do`, `In Progress`, `In Review`, `Done` - other spellings break transitions.

## TypeScript

- Keep `strict: true` - the compiler catches what tests miss.
- No `any` - use `unknown` and narrow it, so the types stay honest.
- No non-null assertions (`!`) - check for null and handle it.
- No `@ts-ignore` - fix the type error instead of hiding it.
- Every lint disable carries a reason: `// eslint-disable-next-line rule -- reason` - so it can be judged later.
- Use `type` over `interface`, except for `MapleApi` - one way to declare shapes; `MapleApi` augments `Window`.
- Named exports only, except where a tool requires a default (config files) - names match at every import site.
- No enums - use string unions, which need no runtime code and compare as plain strings.
- Throw `Error` subclasses only when a caller branches on them - otherwise a plain `Error` message is enough.
- Async functions return `Promise<T>` and never mix in callbacks - one way to wait for a result.

## React

- Function components only - hooks need them and they are shorter than classes.
- Error boundaries are the one class component - React only catches render errors in classes.
- Props arrays are `readonly` - components never mutate what they are given.
- Hooks start with `use` and live in their own file - the rules of hooks rely on the name.
- No `useEffect` for derived state - compute it during render, which avoids an extra render and stale values.
- Read the zustand store through selectors, like `useStore((s) => s.cards)` - re-render only on that slice.
- Draw notices and errors with `Notice`, labels with `Badge`, and dialogs with `Dialog`
  from `src/renderer/src/shell/blocks/` - never hand-roll them, so the same kind of message looks the same everywhere.
- Every button that waits on IPC uses `Button` with `busy` and a `busyLabel` - it shows the work and blocks double clicks.
- A disabled button gives its `reason` as visible text, never `title` - hover is easy to miss. Name an irreversible action
  for what it does and ask to confirm.

## UI

- Write every label, button, heading, menu item, and tab in sentence case: capitalize the first word and names (Maple,
  Jira, Claude, Vibemode) only - never Title Case and never `text-transform: uppercase`.
- Labels, buttons, headings, and empty states take no trailing period; full sentences of help text do.
- A button that opens a dialog or asks for more input ends in `…`; a busy label repeats the button's verb as
  `Verb-ing…`. A confirm dialog's title is a question.
- One word per idea: Delete is gone for good, Remove is gone from Maple only, Move to trash is the vault's delete;
  Cancel backs out before an action, Close leaves after one. A Vibe is a session, Vibemode is the app channel - the UI
  never says beta.
- A confirm for an irreversible action uses `variant="danger"` on its confirm button.
- One meaning per color: `--accent` is the main action and a pressed or selected button, `--accent-strong` is focus,
  links, and selection highlights, `--danger` is errors and destructive actions (and dictation listening), `--warning`
  is caution, `--vibe` is Vibemode, `--info` is the info tone.
- Menus, popovers, and dialogs use `--border` and `--radius-sm` (dialogs `--radius-md`); in-page cards, panels, inputs,
  and separators use `--divider` and `--radius-md`; pills are for badges only.
- Borderless buttons use `data-variant="ghost"` and link-looking buttons `data-variant="link"` - never restyle a button
  locally.
- A selected list or nav row is an `--accent-strong` tint; only tabs use the matching-background look.
- Forms and dialogs end in a right-aligned row with Cancel first and the main button last.
- A config change saves only when its Save button is clicked; Cancel or close with unsaved changes asks before throwing
  them away. The Projects dialog is the exception: it saves each project as it is added or removed.
- Switch views with a segmented button group, filter with checkboxes, and pick one of many with a select.

## Electron

- The renderer talks to the main process only through `window.maple` - one typed, audited IPC surface.
- The main process never imports from `src/renderer` - it runs in Node, not the browser.
- The renderer never imports Node or Electron modules - it runs sandboxed in the browser.
- Both sides may import `src/shared` - shared types and pure helpers live there.
- Run every Claude session in the VM with `--dangerously-skip-permissions` and no `--settings` - hooks and sandbox come from the VM's managed settings.
- The config dir is `MAPLE_CONFIG_DIR`, default `~/.config/maple` - tests point it at a temp dir.
- Read Jira credentials from `MAPLE_JIRA_ENV`, default `~/.config/jira/env` - the file other tools share.
- Never log or display the Jira token - logs and screenshots get shared.
- Every git, gh, and Jira call has a timeout - one stuck call must not freeze Maple.
- PR data comes only from the PR poller - every view shows the same PR state.

## Tests

- Tests sit next to the file they test: `foo.ts` and `foo.test.ts` - easy to find and to keep in sync.
- Use `describe('<unit>')` and `test('<behavior>')` - the output reads as a spec.
- Split each test into `// given`, `// when`, `// then` sections - setup, action, and check stay distinct.
- Use `test.each` tables where cases share a shape - one body, many cases.
- Write the test first and see it fail before implementing - a test that never failed proves nothing.
- Never call real Jira, GitHub, or `claude` - Jira and GitHub tests use recorded JSON in `test/fixtures/`.
- Run `git` only on repos built in a temp dir - tests never touch a real checkout.
- Mock `node-pty` in session tests - no real terminals in CI.
- Sessions run only `make pre-pr` - the sandbox blocks the display, so `make test-e2e`, `make run`, and `make try` fail there by design; CI runs the tests and Taylor runs the app. `make test-live` costs money and is Taylor's to run.
- Hand-test visible changes with `make try` in the card's worktree, never by restarting the real Maple - it has its own sessions, so closing it is safe. End every hand test with `make try-clean`, which stops leftover sessions and deletes the test files.
- Made-up cards for hand testing go in the real Jira project with the `test-card` label and a `[TEST]` summary prefix; move them to `Done` when finished - so they never pass for real work.
- Sessions create the made-up cards a hand test needs, assigned to Taylor and in the active sprint - Taylor's sprint view hides unassigned cards.
