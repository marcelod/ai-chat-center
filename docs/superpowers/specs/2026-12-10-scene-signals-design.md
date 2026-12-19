# Scene signals, configurable stages, office and mine scenes

Backlog ideas 36, 37 and 38 (2026-12-09 and 2026-12-10). Status: **approved by the author on 2026-12-10**.
Mock-up of the settings dialog, the office and the mine, with each signal:
https://claude.ai/artifact/EAqxUqYvEXW8t1NuswHxXV (the office and mine mock-up of idea 36:
https://claude.ai/artifact/Hz1LkKkbTongLsW2YVcPRW).

## Goal

Today every scene (Weather, City, Desk, Aquarium) has five stages driven only by the context percentage, at fixed
limits (`STAGE_FROM = [45, 65, 80, 90]` in `ui/src/components/scene.ts`). This round:

1. lets the author choose, per scene, **what moves it** (context, working agents, 5-hour usage; at least one) and
   the **stage limits**, with "use the same in every scene" and "back to default";
2. adds **reactions** that every scene plays: compaction ("clean-up"), model and effort, a question or permission
   waiting, a cold cache and app messages in the queue; the office and the mine also show a long turn;
3. adds two scenes with **people working**: the office and the mine.

The context pie keeps its fixed warn and danger colours (80% and 90%). The settings change only the backgrounds.

## Decisions (author, 2026-12-09 and 2026-12-10)

- The context pie stays at 80 and 90%.
- Each scene has its own settings, with an option to use the same in every scene.
- Drivers: context, agents and 5-hour usage, at least one, several allowed. "Tokens" means the 5-hour usage of the
  Desk's piggy bank (`/cc usage on`). Whole-session tokens and cost stay out.
- **Each driver moves its own part of the scene** (not the highest stage of all): context moves the scene's stages
  (the mess, the weather, the city), agents add workers, and the 5-hour usage empties a resource (the coffee pot,
  the piggy bank). A driver that is not ticked leaves its part calm: no extra workers, no resource drawn, or the
  first stage.
- **People in the office and the mine follow the agents:** the conversation is one person (orange) and each working
  subagent is one more, up to 12.
- Reactions: compaction, model and effort, question or permission waiting; also cold cache and the app queue; a long
  turn (over 10 minutes) only in the office and the mine. Claude's last action and the 7-day usage: later.
- 5-hour usage in the new scenes: a coffee pot in the office, the shaft lantern's oil in the mine.
- Settings are kept in the browser, like the theme (`localStorage`, `acc.sceneSettings`).

## The parts of each scene

| Scene | Context (stages) | Agents (one each, up to 8; 12 in office and mine) | 5-hour usage (resource) |
| --- | --- | --- | --- |
| Weather | clouds, rain, storm (today) | a bird crossing the sky | a thermometer: the mercury rises; at the limit it bursts |
| City | village to invasion (today) | a delivery drone | a water tower that empties |
| Desk | the mess (today) | a small robot helper on the desk | the piggy bank (today) |
| Aquarium | murky water, algae (today) | a small orange fish | the food jar (today) |
| Office | the mess, phones, alarm, fire | a person at a desk | a coffee pot |
| Mine | carts, falling stones, props, flood | a miner | the shaft lantern's oil |

The 5-hour usage now has stages too, from its own limits (default `[25, 50, 85, 100]`): the resource is full at
stage 0, then three quarters, half, low (stage 3: the piggy bank cries, as today at 85%) and empty or broken at
stage 4 (as today at 100%), with the time the window restarts. The agents have no limits: one worker per agent.

## Settings (data)

`ui/src/components/sceneSettings.ts`:

```ts
export type SceneDriver = 'context' | 'agents' | 'usage';
export type StageLimits = [number, number, number, number];
export type SceneTuning = { drivers: Record<SceneDriver, boolean>; context: StageLimits; usage: StageLimits };
export type SceneReactionKey = 'compact' | 'model' | 'waiting' | 'cold' | 'queue' | 'longTurn';
export type SceneSettings = {
  same: boolean;
  shared: SceneTuning;
  perScene: Record<BackgroundScene, SceneTuning>;
  reactions: Record<SceneReactionKey, boolean>;
};
```

Defaults: every driver on (so the Desk's piggy bank and the Aquarium's food jar stay as today, and the agents add
workers); context `[45, 65, 80, 90]`; usage `[25, 50, 85, 100]`; `same: true`; every reaction on.

Validation (`parseSceneSettings`, pure, tested): each list strictly increasing whole numbers from 1 to 100; at least
one driver (none falls back to context); a bad or old stored value falls back to the default for that field only.
Turning "same" off copies the shared tuning into every scene; turning it on keeps the tuning of the scene on screen.

## Signals and the scene view (the interface between parts A and B)

`ui/src/components/scene.ts`:

```ts
export type ModelFamily = 'opus' | 'sonnet' | 'haiku';
/** What a scene draws, already filtered by the settings. */
export type SceneView = {
  /** Context part: 0 when its driver is off or the context is unknown. */
  stage: SceneStage;
  /** Working subagents to draw as extra workers; 0 when the agents driver is off. */
  agents: number;
  /** The 5-hour usage resource; null when its driver is off or no usage is recorded. */
  usage: { stage: SceneStage; level: number; resetsAt: string } | null;
  /** What Claude is doing (the aquarium's fish, people typing or resting). */
  mood: OverviewState;
  /** Reactions; each false/undefined/0 when its switch is off. */
  compacting: boolean;
  model?: ModelFamily;
  effortHigh: boolean;
  waiting: boolean;
  cold: boolean;
  queued: number;
  longTurn: boolean;
};
export const CALM_VIEW: SceneView;
/** The resource level for a usage stage: 1, 0.75, 0.5, 0.15, 0. */
export function usageLevel(stage: SceneStage): number;
```

`useSceneView(session, usage, now)` builds the `SceneView` from the `SessionView`, the account usage, the settings
and the clock. `ChatBackground` passes `view` to the scene. Each pure model takes the view's pieces it draws.

- `compacting`: a `context.lastCompactAt` newer than 90 seconds that this tab has not played yet; true for 8 seconds.
- `model`: from the reply's model name ("Opus 5.5" → opus); `effortHigh`: effort high, xhigh or max.
- `waiting`: state waiting, needs input, or a pending question.
- `cold`: `coldCache` present. `queued`: messages from the app in the queue. `longTurn`: busy for over 10 minutes.

## Reactions, per scene

| Reaction | Weather | City | Desk | Aquarium | Office | Mine |
| --- | --- | --- | --- | --- | --- | --- |
| Compaction (8 s) | a gust: a broom crosses and the clouds go | a street sweeper crosses | a broom sweeps the desk | a diver vacuums the sand | a cleaner sweeps | a cart takes the rubble to the shaft |
| Model | the balloon's size | the blimp's size | the mug's size | the big fish's size | the main desk's monitor | the main miner's tool: drill, pickaxe, hammer |
| Effort high | the balloon's flame | the blimp's lights | steam over the mug | a bubble trail | focus lines | swing lines |
| Waiting | a flag goes up | a bell rings on the tower | the desk phone rings | a "?" bubble at the glass | the main person raises a hand with "?" | the shaft bell rings, "?" |
| Cold cache | shared: the scene dims, a cobweb in a corner | | | | | |
| Queue | shared: an envelope with the number of queued messages in a corner | | | | | |
| Long turn | — | — | — | — | sweat, coffee cups | sweat |

Shared overlays (`SceneOverlays`) draw the cold cache and the queue the same way in every scene. Reduced motion: the
compaction shows its end state, the bell, the phone and the "?" stay still; nothing loops.

## Office

Pure data in `office.ts`, drawing in `OfficeScene.tsx`. Left to right: a window with the sky (day or night), rows of
desks with monitors, a filing cabinet with the coffee pot, a printer, a wall clock and a door. People type at the
desks (while working; at rest they lean back); the conversation's person wears orange.

| Stage | What changes |
| --- | --- |
| 0 | tidy desks, coffee steaming, a green plant |
| 1 | mugs and loose papers |
| 2 | stacks of paper, phones ringing |
| 3 | lights flicker, papers flying, the plant wilts |
| 4 | chaos: red alarm light, the printer on fire, people running |

## Mine

Pure data in `mine.ts`, drawing in `MineScene.tsx`. A cut through the mountain: sky on top (day or night), three
tunnels, a shaft with a lift and a lantern (5-hour usage), rails and lanterns. Miners swing pickaxes; the
conversation's miner wears an orange helmet.

| Stage | What changes |
| --- | --- |
| 0 | calm tunnels, lanterns lit |
| 1 | an ore cart on the rails |
| 2 | two carts, stones and drops falling |
| 3 | crooked props, more stones, dust |
| 4 | chaos: warning light, the lowest tunnel floods, everyone runs to the shaft |

## Settings screen

Settings → **Scenes** (a row like Theme and Language) opens a dialog; the background picker shows "Adjust scenes"
under the scenes, which opens it on that scene. The dialog:

- the switch **Use the same settings in every scene**; off, a row of scene tabs;
- **What moves the scene:** three checkboxes, at least one (the last one cannot be unticked); "5-hour usage" says it
  needs `/ai-chat-center:cc usage on`;
- **Stage limits** for context and for 5-hour usage (when ticked): four number fields with a five-colour bar, an
  error when a limit is not above the one before (the bad value is not saved), and **Back to default**;
- **Reactions:** switches shared by every scene;
- **Preview:** buttons 0–4 that show the conversation's scene at that stage for 10 seconds.

Changes apply at once. Every string goes in `en.json` and `pt-BR.json`.

## Parts and order

- **A:** `scene.ts` view types, `sceneSettings.ts`, `useSceneView`, `SceneOverlays`, the dialog, the parts and
  reactions in the four scenes that exist.
- **B** (in parallel, in another worktree, after A's interface commit): `office.ts`, `mine.ts`, their components,
  `BACKGROUND_SCENES` + swatches, tests.
- One version bump, CHANGELOG and both READMEs in the `build:` commit at the end.

## Not in this round

Whole-session tokens and cost (idea 18 or the mod of idea 25), Claude's last action, the 7-day usage, scene packs
(idea 35).
