# Long conversation in the app (design)

Backlog "Rodada de desempenho (levantamento de 2026-12-01)", item 2. `ChatView` rendered every event
(`events.map(render)`) with no memo: opening a 4000-event conversation took 1.5 to 3.5 s in the browser,
and every update, also from another session (App renders ChatView again), rendered every bubble again.

## Rendered part (ui/src/components/ChatView.tsx)

- Only events `first` to `end` (end excluded) are rendered. `range` state: `null` follows the newest
  `WINDOW` (200) events; `{ first, end: null }` follows the newest from `first` on; `{ first, end }` stays
  put (the search moved it far back).
- "Load earlier messages (n hidden)" at the top adds `PAGE` (200) events. Before the change it saves
  `scrollHeight - scrollTop`; a layout effect on `first` puts it back, so the same messages stay in view.
- Stick-to-bottom is unchanged while following; a part that stays put is never scrolled by new events.
  Below it: "Load later messages (n hidden)" and "Go to the latest". Sending a message from there goes back
  to the latest, where the message appears.
- Each rendered event sits in `<div data-ev={index} class="contents">` (no box of its own, so the flex
  layout and `self-start/end` of the bubbles are unchanged); the search reads the index from it.

## Memo

- `EventRow` (memo) renders one event. Props: the event object, `pendingQuestion` and `answersFromApp`
  (false for anything but a question) and two stable callbacks (`useCallback` over refs to the latest
  `onAnswer`/`onRelease`). `mergeEvents` keeps the object of an unchanged event, so a new event or another
  session's update renders no other bubble; an event replaced by a new object (same id) renders again.
- The file-links context value is memoized on `[panel, existing]`; `useExistingFiles` returns a new set only
  when an answer came. App passes module-level empty lists instead of `?? []`.
- `candidatePaths` caches the paths of each event object (WeakMap): it ran the path regex over the whole
  conversation at every new event.

## Search in the conversation (ui/src/useFindInChat.ts)

- The query passes through `useDebounced` (200 ms); closing the bar or a too-short text clears at once;
  `initialSearch` (a hit picked in the list) searches at once.
- The DOM search (`findRanges`, highlights) is unchanged and runs over the rendered part. The whole list is
  searched in the data with `eventHits` (shared `eventText` + `fold`, folded text cached per event object).
- `useFindInChat(root, query, shown, { hits, first, end, reveal })`. Hits before `first` or from `end` on
  are "outside"; the counter then reads "i of n+" (title: there are more).
  - New text: the newest occurrence; if there are hits after the part, or none in it but some before,
    `reveal` renders that event first.
  - ↑ from the oldest rendered occurrence: the nearest hit before is revealed, then the last occurrence in an
    event before the old one (by `data-ev`) is selected; none before at all wraps to the newest. ↓ is the
    mirror. A data hit with no visible occurrence (a collapsed agent message) reveals the next one.
- `reveal(i)` grows the part to `i`; when it would exceed `MAX_SPAN` (400) the part moves: `[i, i+WINDOW)`
  going back, `[i+1-WINDOW, i+1)` going forward; it follows the newest again when that is within reach.

## Measured (browser)

`ui/perf/`: a page that mounts ChatView with N synthetic events (about 2 KB each, mix of user, Markdown
replies with code, tool groups and agent messages), a production build, and `run.mjs`, which drives a
headless Chrome over CDP. Before and after were built from the same harness and run interleaved on the same
machine (other work was running; the first "before" run read 1.3 s / 3.5 s).

```
cd ui && npx vite build --config perf/vite.config.ts && npx vite preview --config perf/vite.config.ts &
RUNS=5 node perf/run.mjs 1600 4000
```

| (median ms)                         | 1600 before | 1600 after | 4000 before | 4000 after |
|-------------------------------------|------------:|-----------:|------------:|-----------:|
| open, render to painted             | 530–695     | 72–98      | 1510–1760   | 63–74      |
| other session update, React work    | 18–21       | 0.8–1.1    | 49          | 0.7–0.8    |
| new message, React work             | 19–22       | 2.5        | 51–53       | 2.3–3.0    |
| update to painted (floor: 1 frame)  | 19–24       | 17         | 54–60       | 17         |
| search a word of event 1, to counter| 57–67       | 275–300    | 186–228     | 275–300    |

The search after includes the 200 ms wait for a pause in typing; its own work is about 80–100 ms (render
the 200 events around the hit). Before, the search was fast because the whole conversation was already
rendered at open.
