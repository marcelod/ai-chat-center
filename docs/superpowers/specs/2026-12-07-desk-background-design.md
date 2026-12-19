# Desk background with a piggy bank for the 5-hour usage (0.9.6)

A third scene next to Weather and City (specs 2026-12-07-weather-background and 2026-12-07-city-background): a
desk that gets messier as the session's context fills up, and a piggy bank that empties as the account's 5-hour
usage grows. Mockup approved by the author on 2026-12-07 (board "Fundo de mesa" in
https://claude.ai/artifact/EbJW7tCSjWRPAVq1pgrooM).

- ⋮ → Background → Scenes → Desk; stored as `{kind: 'scene', value: 'desk'}`. Chat mode only.
- Same stages and clock as the other scenes (`ui/src/components/scene.ts`: 45, 65, 80 and 90%; day 6:00–17:59):

  | Context | Stage | Desk | Window |
  |---|---|---|---|
  | below 45% | tidy | laptop, coffee with steam, lamp, plant | clear: sun, or moon and stars |
  | 45–64% | in use | papers, a book, the first sticky note | cloudy |
  | 65–79% | busy | second mug, pens, paper balls, more notes | light rain |
  | 80–89% | messy | leaning paper stack, pizza box, energy drink, wilted plant | heavy rain |
  | 90% and more | meltdown | spilled coffee, laptop alert with smoke, papers flying, spinning clock, blinking lamp, a cat | storm with lightning |

- The window uses the weather scene's sky and cloud colours (`weather.ts`); its clouds are drawn inside one layer
  the size of the glass, so none leaves the window.
- The window, the laptop and the piggy bank stand in a 300 px group on the right, clear of Claude's wide replies
  on the left; the desk spans the whole width, with litter spread to the left of the group from 45%.
- Piggy bank (`piggyModel`): from `Usage.fiveHour`, the same record as the usage meter. 16 coins at 0% used, fewer as
  it grows (no coin falling into the slot: removed in 0.9.7 at the author's request), crying with one coin under 15% left, broken
  (two halves and shards) at 100% with a tag "broke · back at HH:MM" (the window's reset time). A window whose reset
  time has passed counts as 0%. No usage recorded (`/cc usage on` is off) or a detached status line: no piggy bank.
- Paused while the page is hidden; still with reduced motion (lightning and flying papers hidden).
  The same light veil as the other scenes.
