# Aquarium background: context, what Claude is doing and the 5-hour usage (0.9.8)

A fourth scene next to Weather, City and Desk (specs 2026-12-07-weather-background, 2026-12-07-city-background,
2026-12-07-desk-background). Mockup approved by the author on 2026-12-08 (board "Fundo de aquário" in
https://claude.ai/artifact/EbJW7tCSjWRPAVq1pgrooM).

- ⋮ → Background → Scenes → Aquarium; stored as `{kind: 'scene', value: 'aquarium'}`. Chat mode only. The picker's
  scene buttons are now two by two.
- Same stages and clock as the other scenes (`ui/src/components/scene.ts`: 45, 65, 80 and 90%; day 6:00–17:59; at
  night only the tank's light):

  | Context | Stage | Shows |
  |---|---|---|
  | below 45% | clear | clear water with light rays, castle, diver ornament, three fish |
  | 45–64% | algae | greener water, first algae, four fish |
  | 65–79% | green | long algae, a snail climbing the glass, slime on the glass |
  | 80–89% | murky | murky water, dirty sand, a diver comes in to clean with a sponge |
  | 90% and more | swamp | the kraken's tentacles, the Loch Ness monster crossing, the glass cracking and leaking, the diver swimming away fast |

- The fish follow what Claude is doing (`sessionState` from `overview.ts`, the overview panel's three states):
  working: they cross fast and the filter bubbles; waiting for the user (a prompt, a question, Needs input): they
  stop and come to the glass on the right, facing the user; stopped: they swim slowly with few bubbles.
- Fish, the diver and the monster cross the whole width (`left` animated in percent), so no width measuring.
- Food jar (top right, `foodModel`): from `Usage.fiveHour` through `fiveHourUsed` (shared with the desk's piggy
  bank): full at 0% used, empty at 100% with "out of food · back at HH:MM". No usage recorded or a detached status
  line: no jar. Nothing falls from it (the author asked for no falling coin on the desk).
- Paused while the page is hidden; with reduced motion the fish, diver and monster stay where they are and the
  rest stops. The same light veil as the other scenes.
