# Weather background (0.9.3)

A conversation background that shows how full the session's context is: a clear sky that clouds over, rains
and storms as the context fills up. Mockup approved by the author on 2026-12-07:
https://claude.ai/artifact/EbJW7tCSjWRPAVq1pgrooM

## What the user sees

- ⋮ → Background has a new "Scenes" group with one entry, "Weather". It is stored like the other presets
  (`{kind: 'scene', value: 'weather'}` in `backgrounds/<sid>.json`), so it is per conversation.
- Chat mode only. Terminal mode replaces the message area, so the scene is not drawn there.
- Stages, from the context percentage the context pie already shows (`contextPct` in `ContextMeter.tsx`):

  | Context | Stage |
  |---|---|
  | unknown or below 45% | clear: the sun by day; the moon and stars by night; no clouds |
  | 45–64% | cloudy |
  | 65–79% | light rain |
  | 80–89% | heavy rain (the pie turns yellow at 80%) |
  | 90% and more | storm with lightning (the pie turns red at 90%) |

- Day from 6:00 to 17:59 on the computer's clock, night otherwise, checked every minute. The app theme stays
  independent of it.
- A `/compact` lowers the percentage, so the sky clears again. Stages fade into each other (2 s).
- The veil over the scene is lighter than the one over the other backgrounds (40% of the page colour instead
  of 76%), so the scene shows; message bubbles are filled, so they stay readable.
- The avatar of a conversation with the scene shows the clear day sky.

## Accessibility and cost

- Lightning is a soft flash (at most 30% opacity) twice in 0.3 s every 8 s, never a fast blink.
- `prefers-reduced-motion`: no falling rain, no drifting clouds, no lightning, no fades.
- The animations pause while the page is hidden (`visibilitychange`). Only CSS transforms and opacity are
  animated; at most 8 clouds and 160 drops.

## Code

- `src/shared/background.ts`: `BACKGROUND_SCENES`, the `scene` preset kind; `src/core/background.ts`
  validates it.
- `ui/src/components/weather.ts`: stage cuts, clock, colours and counts; `WeatherScene.tsx` draws it;
  `ChatBackground.tsx` picks it for a scene background; the CSS (`.wx-*`) is in `index.css`.
