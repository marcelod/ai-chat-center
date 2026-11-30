# Small fixes A2 (0.6.16): subagent transcript, modal keyboard, Windows paths in the side panel

From the "Para depois" list of the 2026-11-27 review (`docs/backlog.md`).

## 1. Subagent transcript does not pull the reader to the end

- `SubagentTranscript` keeps whether the reader is within 80 px of the end (updated on scroll; true at first).
  New output scrolls to the end only then, so reading earlier output of a running subagent is not interrupted.
- `usePolled(load, ms, { maxMs, stop })`: with `maxMs`, every unchanged answer doubles the wait up to `maxMs`
  and a changed one goes back to `ms`; with `stop`, no load after the first good one. The subagent list keeps
  its fixed 3 s. The transcript uses `maxMs = SUBAGENT_IDLE_POLL_MS` (15 s): a finished subagent (whose
  transcript never changes) is read every 15 s instead of every 3 s; a running one goes back to 3 s as soon
  as it writes.
- `SubagentTranscript` takes an optional `finished` prop that stops polling. `ChatView` (owned by another
  front in this round) does not pass it yet; passing the subagent's status from the list is a one-line
  follow-up.

## 2. Modal dialogs keep Tab inside

- `ui/src/components/useDialogKeys.ts`: `useDialogKeys(box, onEscape)` listens on the document. Escape calls
  `onEscape` wherever the focus is. Tab wraps from the last tabbable element to the first (Shift+Tab the other
  way) and brings focus that fell outside back in; between the edges the browser's own order is kept.
- Used by `NewSessionDialog`, `StoppedSessionsDialog` (Escape still ignored while busy) and
  `BackgroundPicker` (replacing its own copy). `ChatMenu` is a menu, not a modal: Tab closes it, unchanged.
- The side panel, when it covers the screen (below Tailwind's `md`, `max-width: 767.98px`), sets `inert` on the
  siblings of itself and of each ancestor up to `body`, follows the media query, and removes only what it set
  when it closes or the screen becomes wide.

## 3. Windows paths in the side panel

- `PATH_BODY` accepts `/` or `\` as separator and an optional drive prefix (`C:\`, `C:/`). Separators are not
  name characters, so the scan stays linear (perf tests added for `\` and drive runs). The emphasis look-behind
  also excludes `\`.
- `normalizePath` turns `\` into `/`. Every path given to the hub (`files/exists`, the file route) and every
  link href is normalized; the link text keeps what was written. `src\a.ts` and `src/a.ts` are one path.
- `resolveRelative` keeps a drive root (`C:/`) like `/`; `localLinkTarget` does not take a drive for a URL
  scheme. `baseName` in the panel splits on both separators.
- Hub: no change. On Windows Node's `path` takes `/` and drives; `path.relative` is case-insensitive there, so
  the realpath/inside-folder checks apply unchanged. On Linux/macOS a `C:/…` path resolves inside the session
  folder and is simply not found.
