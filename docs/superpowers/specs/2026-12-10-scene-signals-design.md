# Scene signals, configurable stages, office and mine scenes

Backlog ideas 36, 37 and 38 (2026-12-09 and 2026-12-10). Status: **draft, waiting for the author's approval**
(stage 1). Nothing here is implemented yet. Mock-up of the settings dialog, the office and the mine, with each
signal: https://claude.ai/artifact/EAqxUqYvEXW8t1NuswHxXV (the office and mine mock-up of idea 36:
https://claude.ai/artifact/Hz1LkKkbTongLsW2YVcPRW).

## Goal

Today every scene (Weather, City, Desk, Aquarium) has five stages driven only by the context percentage, at fixed
limits (`STAGE_FROM = [45, 65, 80, 90]` in `ui/src/components/scene.ts`). This round:

1. lets the author choose, per scene, **what moves it** (context, working agents, 5-hour usage; at least one) and
   **the four limits** of each of those, with "use the same in every scene" and "back to default";
2. adds **reactions** that every scene plays on top of its stage: compaction ("clean-up"), model and effort, and a
   question or permission waiting;
3. adds two scenes with **people working**: the office and the mine.

The context pie keeps its fixed warn and danger colours (80% and 90%). The settings change only the backgrounds.

## Decided by the author

- The context pie stays at 80 and 90%.
- Each scene has its own limits, with an option to use the same in every scene.
- Drivers: context, agents and 5-hour usage, at least one, several allowed. "Tokens" means the same 5-hour usage as
  the Desk's piggy bank and the Aquarium's food jar (`/cc usage on`). Whole-session tokens and cost stay out.
- Reactions in: compaction, model and effort, a question or permission waiting.

## Open for the author (the mock-up shows each option)

1. **People in the office and the mine.** Proposed: follow the drivers. With "agents" ticked, one person for the
   conversation plus one per working subagent (up to 12); without it, by stage (1, 3, 6, 9, 12). Alternative: a
   separate "People" setting (by agent / by stage) per scene.
2. **Several drivers in one scene.** Proposed: **the highest stage among them** moves the whole scene. It works the
   same in all six scenes and needs no new drawing. Alternative: each driver moves its own part of the scene (for
   example, in the office, context = mess, agents = people, usage = the coffee pot), which needs a design per scene
   and leaves the others half-calm, so it is harder to read.
3. **Optional signals from idea 37.** Proposed:
   - **yes:** cold cache (dust and cobwebs, the scene's lights dim) and app messages in the queue (envelopes / a
     postman), both cheap and already in `SessionView`;
   - **yes, only in the office and the mine:** a long turn (`busySince` over 10 minutes: sweat, coffee mugs, a
     yawn);
   - **later:** Claude's last action (needs a mapping from tool events to drawings for six scenes) and the 7-day
     usage (moves too slowly to see, and would confuse next to the 5-hour one).
4. **5-hour usage drawn in the new scenes** (as the piggy bank): proposed a coffee pot that empties in the office
   and the oil of the shaft lantern in the mine; at the limit, empty with the time the window restarts.
5. **Where the settings are kept.** Proposed: in the browser, like the theme (`localStorage`, `acc.sceneSettings`):
   no hub change, no protocol change. Downside: the app window and a browser tab keep separate settings. The
   alternative is the hub config (`PUT /api/config`, like the language), shared by every window.

## Settings (data)

```ts
export type SceneDriver = 'context' | 'agents' | 'usage';
/** The first value of stages 1–4: percentages for context and usage, working subagents for agents. */
export type StageLimits = [number, number, number, number];
export type SceneTuning = { drivers: SceneDriver[]; limits: Record<SceneDriver, StageLimits> };
export type SceneSettings = {
  /** One tuning for every scene ("use the same in every scene"), or one per scene. */
  same: boolean;
  shared: SceneTuning;
  perScene: Partial<Record<BackgroundScene, SceneTuning>>;
  reactions: { compact: boolean; model: boolean; waiting: boolean; cold: boolean; queue: boolean; longTurn: boolean };
};
```

Defaults: drivers `['context']`; context `[45, 65, 80, 90]` (today's stages, so nothing changes until the author
touches the settings); usage `[45, 65, 80, 90]`; agents `[1, 2, 4, 6]`; `same: true`; every reaction on.

Validation (a pure function, tested): each list strictly increasing; percentages 1–100; agents 1–20, whole numbers;
at least one driver. A bad or old stored value falls back to the default for that field only. Turning "same" off
copies the shared tuning into each scene; turning it on asks which scene's tuning to keep (the one on screen).

## Signals (the interface between parts A and B)

```ts
export type SceneSignals = {
  day: boolean;
  /** Context percentage of the auto-compact window; undefined while unknown. */
  contextPct?: number;
  /** Working subagents (agentsWorking), 0 when none. */
  agents: number;
  /** The account's 5-hour usage (0–100), undefined with `usage off` or a detached status line. */
  usagePct?: number;
  usageResetsAt?: string;
  /** What Claude is doing, as the overview counts it. */
  mood: OverviewState;
  /** A question, a permission or "needs input" waiting for the author. */
  waiting?: 'permission' | 'question' | 'input';
  /** Family of the model of the last reply, and the effort of the last prompt. */
  model?: 'opus' | 'sonnet' | 'haiku' | 'other';
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** A compaction ran in the last 90 seconds (each `lastCompactAt` plays once per tab). */
  compacting: boolean;
  cold: boolean;
  queued: number;
  /** The running turn started more than 10 minutes ago. */
  longTurn: boolean;
};

/** The stage of one driver; a driver without data is stage 0. */
export function driverStage(driver: SceneDriver, s: SceneSignals, limits: StageLimits): SceneStage;
/** The scene's stage: the highest among its drivers (decision 2). */
export function sceneStage(s: SceneSignals, t: SceneTuning): SceneStage;
/** What the scene component receives. Reactions switched off arrive as false / undefined. */
export type SceneProps = { stage: SceneStage; signals: SceneSignals; people?: number };
```

`ChatBackground` builds `SceneSignals` once from the `SessionView`, the usage and the clock (`useSceneSignals`),
reads the settings, computes the stage and passes `SceneProps` to the scene. Each scene's pure model
(`weatherModel`, `cityModel`, `deskModel`, `aquariumModel`, new `officeModel`, `mineModel`) takes the stage plus
the few signals it draws, so the models stay pure and testable.

## Reactions, per scene

| Reaction | Weather | City | Desk | Aquarium | Office | Mine |
| --- | --- | --- | --- | --- | --- | --- |
| Compaction (8 s, once) | a gust blows the clouds away, a rainbow | a street sweeper crosses, the litter goes | a broom sweeps the desk clean | a diver vacuums the sand, the water clears | a cleaner sweeps, the papers vanish | a cart carries the rubble to the shaft |
| Model (Opus, Sonnet, Haiku) | balloon size | blimp size | mug size | the big fish's size | the orange-shirt person's desk (large, medium, small) | the main miner's tool: drill, pickaxe, hammer |
| Effort (high and above) | the balloon's flame | the blimp's propeller | steam over the mug | a bubble trail | focus lines, faster typing | faster swings |
| Waiting | a flag goes up | the traffic light turns red, the clock-tower bell | the desk phone rings | fish come to the glass and a "?" bubble | the main person raises a hand with "?" | the main miner rings the shaft bell |
| Cold cache (opt.) | haze | street lights off, dust | dust and a cobweb on the lamp | the filter stops | lights off, cobweb | lanterns dim, cobweb |
| Queue (opt.) | — | a postman at the door | envelopes on the desk | — | a postman with N letters | a letter at the shaft |
| Long turn (opt.) | — | — | — | — | sweat, coffee cups | sweat, a water bottle |

Reduced motion (`prefers-reduced-motion`): the compaction shows its end state with no movement; the bell, the phone
and the "?" stay still; nothing loops.

## Office

Pure data in `office.ts`, drawing in `OfficeScene.tsx`, like the other scenes. Left to right: a window with the
weather scene's sky (day or night), rows of desks with monitors, a printer, a coffee pot (5-hour usage) and a wall
clock. People type at the desks; the conversation's person wears orange.

| Stage | What changes |
| --- | --- |
| 0 | tidy desks, coffee steaming, plants |
| 1 | mugs and loose papers |
| 2 | stacks of paper, phones ringing (silent, lines only) |
| 3 | lights flicker, papers flying, the plant wilts |
| 4 | chaos: red alarm light, the printer on fire, people running |

## Mine

Pure data in `mine.ts`, drawing in `MineScene.tsx`. A cut through the mountain: sky on top (day or night), three
tunnels, a shaft with a lift, rails and lanterns. Miners swing pickaxes at the rock; the conversation's miner wears an
orange helmet.

| Stage | What changes |
| --- | --- |
| 0 | calm tunnels, lanterns lit |
| 1 | ore carts on the rails |
| 2 | stones and drops falling |
| 3 | crooked props, dust |
| 4 | chaos: warning light, the lowest tunnel floods, everyone runs to the shaft |

People: decision 1. Each person and miner is placed from fixed seeded positions, so the scene looks the same on
every render; above 12 the extras are not drawn.

## Settings screen

Settings → **Scenes** (a row like Theme and Language) opens a dialog; the background picker shows "Adjust scene"
under the scenes, which opens the same dialog on that scene. The dialog:

- a row of scene tabs (Weather, City, Desk, Aquarium, Office, Mine) and the switch **Use the same in every scene**
  (with it on, the tabs disappear);
- **What moves the scene:** three checkboxes, at least one ticked (the last one cannot be unticked). "5-hour usage"
  says when `usage` is off that it needs `/ai-chat-center:cc usage on`;
- **Stage limits**, one line per ticked driver: four number fields with a five-colour bar under them, and
  **Back to default**;
- **Reactions:** switches, shared by every scene;
- **Preview:** buttons 0–4 that show the scene at that stage for 10 seconds in a small frame, so each stage can be
  checked without filling a context.

Changes apply at once. Every string goes in `en.json` and `pt-BR.json`.

## Parts and order

- **A (first):** `scene.ts` signals and stages, settings storage and validation, `useSceneSignals`, the dialog, the
  reactions in the four scenes that exist. Tests: stage per driver, the max rule, validation and fallbacks, the
  dialog (at least one driver, same-for-all, default), each reaction's model flag, reduced motion.
- **B (after A's interfaces are committed, in another worktree):** `office.ts`, `mine.ts`, their components, the
  picker swatches and avatars, tests per stage, day and night, people count. Then a merge of A and B.
- One version bump, CHANGELOG and both READMEs (the new setting) in the `build:` commit at the end.

## Not in this round

Whole-session tokens and cost (idea 18 or the mod of idea 25), Claude's last action, the 7-day usage, scene packs
(idea 35).
