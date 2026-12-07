# City background and context measured to the compaction point (0.9.4)

## City scene

A second scene next to Weather (spec 2026-12-07-weather-background): a village that grows into a packed city
and ends in an alien invasion as the session's context fills up. Mockup approved by the author on 2026-12-07
(board "Fundo de cidade" in https://claude.ai/artifact/EbJW7tCSjWRPAVq1pgrooM).

- ⋮ → Background → Scenes → City; stored as `{kind: 'scene', value: 'city'}`. Chat mode only.
- Same stages and clock as Weather (`ui/src/components/scene.ts`: 45, 65, 80 and 90%; day 6:00–17:59):

  | Context | Stage | Shows |
  |---|---|---|
  | below 45% | village | three houses, a low building, trees, one car, sun or moon |
  | 45–64% | neighbourhood | mid-rise buildings, more cars, one bus |
  | 65–79% | downtown | skyscrapers, a crane, steady traffic, a motorcycle |
  | 80–89% | metropolis | traffic jam, motorcycles, people walking, helicopter, smog |
  | 90% and more | invasion | people running, more traffic, a plane and a helicopter, an LED screen and neon strips, a monster on the horizon and a UFO beaming up an alien |

- The skyline is made of 300 px blocks side by side (odd ones mirrored), as many as the width needs (up to 8,
  measured with a ResizeObserver); the one-off pieces sit in the second block from the right
  (0.9.5; the first on a narrow screen), clear of Claude's wide replies on the left. Vehicles, people and aircraft cross
  the whole width (`--city-w`) at the same speed whatever the width.
- Vehicles of a lane share one speed and are evenly spaced, so none drives over another; the back lane drives
  right, the front lane left, headlights on the side they face. One bus per twelve vehicles of the back lane.
- At night about half the windows are dark and one in ten goes on and off over 9–23 s.
- Paused while the page is hidden; still with reduced motion. The same light veil as Weather.

## Context percentage to the compaction point

Since Claude Code 2.1.336 its status line `used_percentage` is measured against the auto-compact window, not the
full context window (code.claude.com/docs/en/statusline, "Context window fields"); on a 1M model on `auto` that
window is 400k and it compacts near 367k. The app divided by the full window, so it showed 25% where Claude Code
showed 62%, and on a 1M session the pie, its colours and the scenes never got past the first third.

- The status line wrapper (`/cc usage on`) derives the auto-compact window from `used_percentage` and the tokens
  in use (`current_usage`, else `total_input_tokens`): snapped to the full window within 3%, else rounded to
  1000 tokens, skipped under 5%. It is stored next to the window size in `meta/<sid>.json` (`compactWindow`).
- Without it (`shared/context.ts` `compactLimit`): 400k on a 1M window while the context is under it, else the
  window itself.
- `ContextUsage.limit` (absent when it equals the window) and `limitExact`. The pie, its 80/90% colours, the
  overview chip and the scenes use `used / limit`. The tooltip keeps "used / window tokens", says how much is left
  until it compacts and near how many tokens it compacts, and says when the point is estimated.
