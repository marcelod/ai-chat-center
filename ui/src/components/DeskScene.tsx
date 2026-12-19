import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { agentMugs, CLAUDE_MUG, computerKind, DESK_TOP, deskModel, GROUP_W, piggyModel, type ComputerKind, type Piggy } from './desk';
import { seeded, type SceneView } from './scene';
import { AskBubble, ResetTag, SceneOverlays, Sweep } from './SceneExtras';
import { defaultNow, useDaytime, usePageHidden } from './useScene';
import { CLOUD_COLOR, SKY } from './weather';

const abs = (s: CSSProperties): CSSProperties => ({ position: 'absolute', ...s });
const NOTE_COLORS = ['#ffe066', '#ffadc6', '#b7f0a5', '#a5d8ff'];
/** Sticky notes on the wall (some on the monitors' edges): left and bottom inside the group. */
const NOTES: [number, number][] = [[150, 206], [236, 200], [176, 168], [130, 158], [262, 160], [208, 136], [148, 122], [244, 116], [122, 190]];
/** Clouds inside the window glass (84 × 64): centre and radii, more of them each stage. */
const WINDOW_CLOUDS: [number, number, number, number][] = [[22, 14, 18, 8], [32, 9, 12, 8], [60, 24, 20, 8], [70, 18, 12, 7], [18, 36, 16, 7], [62, 44, 18, 7], [44, 30, 14, 6]];
const CLOUDS_AT = [0, 3, 4, 6, 7] as const;
/** A sheet of lined paper. */
const SHEET = 'repeating-linear-gradient(180deg, #fbfbfb 0 3px, #dfe4ec 3px 4px)';
/** The agents' mugs, after Claude's blue one. */
const MUG_COLORS = ['#2a9d8f', '#e9c46a', '#e76f51', '#9b5de5', '#f15bb5', '#8d99ae'];
/** Where the smoke rises from each computer's screens in the last stage (left, bottom inside the group). */
const SMOKE: Record<ComputerKind, [number, number][]> = {
  workstation: [[126, 156], [212, 156]],
  'laptop-monitor': [[212, 146], [124, 120]],
  laptop: [[167, 120]],
};
/** Fog trickles down the glass with a cold cache: left, top, height. */
const DRIPS: [number, number, number][] = [[12, 30, 16], [27, 36, 12], [52, 26, 20], [66, 40, 10]];

function Ball({ left, bottom, testid }: { left: number | string; bottom: number; testid?: string }) {
  return <span data-testid={testid} style={abs({ left, bottom, width: 10, height: 9, borderRadius: '50% 45% 55% 48%', background: 'radial-gradient(circle at 35% 35%, #ffffff, #e4e6ea 60%, #c9ccd2)', boxShadow: '0 1px 1px rgb(0 0 0 / 0.15)' })} />;
}

/** A pen lying on the desk, its cap dark. */
function Pen({ left, bottom, width, color, turn, testid }: { left: number | string; bottom: number; width: number; color: string; turn: number; testid?: string }) {
  return <span data-testid={testid} style={abs({ left, bottom, width, height: 3, borderRadius: 2, background: `linear-gradient(90deg, #2b2f38 0 3px, ${color} 3px)`, transform: `rotate(${turn}deg)` })} />;
}

/** Code on a screen; `at` places and scales it in the computer's 170 × 110 drawing. */
function Code({ at }: { at: string }) {
  return (
    <g transform={at}>
      <rect x="0" y="0" width="22" height="2.5" rx="1.2" fill="#7dd3fc" />
      <rect x="5" y="5" width="30" height="2.5" rx="1.2" fill="#c4b5fd" />
      <rect x="5" y="10" width="18" height="2.5" rx="1.2" fill="#86efac" />
      <rect x="10" y="15" width="26" height="2.5" rx="1.2" fill="#fda4af" />
      <rect x="5" y="20" width="14" height="2.5" rx="1.2" fill="#fde68a" />
      <rect x="0" y="25" width="20" height="2.5" rx="1.2" fill="#7dd3fc" />
    </g>
  );
}

/** A test run on the second screen. */
function Tests({ at }: { at: string }) {
  return (
    <g transform={at}>
      <rect x="0" y="0" width="34" height="9" rx="1.5" fill="#86efac" opacity=".85" />
      <rect x="0" y="12" width="22" height="2.5" rx="1.2" fill="#c4b5fd" />
      <rect x="0" y="17" width="30" height="2.5" rx="1.2" fill="#7dd3fc" />
      <rect x="0" y="22" width="16" height="2.5" rx="1.2" fill="#fde68a" />
      <rect x="0" y="27" width="26" height="2.5" rx="1.2" fill="#fda4af" />
    </g>
  );
}

/** The alert triangle a screen shows in the last stage. */
function Alert({ at }: { at: string }) {
  return (
    <g transform={at}>
      <path d="M9 0 L18 16 L0 16 Z" fill="none" stroke="#ffd1d1" strokeWidth="2" strokeLinejoin="round" />
      <rect x="8" y="5" width="2" height="6" fill="#ffd1d1" />
      <rect x="8" y="12.5" width="2" height="2" fill="#ffd1d1" />
    </g>
  );
}

/** A laptop's lid and base, at `x`: Haiku's small one, or the bigger one beside Sonnet's monitor. */
function Laptop({ x, big = false, screen, children }: { x: number; big?: boolean; screen: string; children: ReactNode }) {
  const w = big ? 58 : 54;
  const h = big ? 40 : 38;
  const base = big ? 70 : 66;
  return (
    <>
      <rect x={x + 6} y={102 - h} width={w} height={h} rx="3.5" fill="#2b2f38" />
      <rect x={x + 9} y={105 - h} width={w - 6} height={h - 7} rx="1.5" fill={screen} />
      <path d={`M${x} 102 H${x + base} L${x + base - 4} 108 Q${x + base - 5} 110 ${x + base - 8} 110 H${x + 8} Q${x + 5} 110 ${x + 4} 108 Z`} fill="#b8c0cf" />
      <rect x={x + (base - 16) / 2} y="102" width="16" height="2" rx="1" fill="#8a93a6" />
      {children}
    </>
  );
}

/**
 * The computer follows the model (scene review 0.11.12): Haiku a small laptop, Sonnet (or an unknown model) a
 * laptop with a monitor beside it, Opus (and Fable) a workstation with two large monitors.
 */
function Computer({ kind, chaos, day }: { kind: ComputerKind; chaos: boolean; day: boolean }) {
  const screen = chaos ? '#5a0f16' : '#1d2230';
  const glow = !day || chaos ? `drop-shadow(0 0 9px ${chaos ? 'rgb(255 60 60 / 0.6)' : 'rgb(120 170 255 / 0.4)'})` : 'none';
  return (
    <div data-testid="desk-computer" data-computer={kind} data-alert={chaos || undefined} className={chaos ? 'dk-blink' : undefined} style={abs({ left: 84, bottom: 76, width: 170, height: 110, filter: glow })}>
      <svg width="170" height="110" viewBox="0 0 170 110" aria-hidden>
        {kind === 'workstation' && (
          <>
            <rect x="38" y="88" width="8" height="16" fill="#5b6170" />
            <rect x="25" y="102" width="34" height="4" rx="2" fill="#4b5060" />
            <rect x="124" y="88" width="8" height="16" fill="#5b6170" />
            <rect x="111" y="102" width="34" height="4" rx="2" fill="#4b5060" />
            <rect x="2" y="30" width="80" height="60" rx="3.5" fill="#22262f" />
            <rect x="6" y="34" width="72" height="48" rx="1.5" fill={screen} />
            <circle cx="42" cy="86" r="1" fill="#5b6170" />
            <rect x="88" y="30" width="80" height="60" rx="3.5" fill="#22262f" />
            <rect x="92" y="34" width="72" height="48" rx="1.5" fill={screen} />
            <circle cx="128" cy="86" r="1" fill="#5b6170" />
            <rect x="45" y="102" width="80" height="7" rx="2" fill="#d5d9e2" />
            <path d="M48.5 105.5 H121.5" stroke="#aab1c0" strokeWidth="3" strokeDasharray="4.2 1.6" />
            <ellipse cx="139" cy="106.5" rx="5" ry="3" fill="#d5d9e2" />
            <path d="M139 103.5 V106" stroke="#aab1c0" strokeWidth=".8" />
            {chaos ? (
              <>
                <Alert at="translate(31 47) scale(1.2)" />
                <Alert at="translate(117 47) scale(1.2)" />
              </>
            ) : (
              <>
                <Code at="translate(13 41) scale(1.3)" />
                <Tests at="translate(99 41) scale(1.3)" />
              </>
            )}
          </>
        )}
        {kind === 'laptop-monitor' && (
          <>
            <rect x="120" y="94" width="8" height="10" fill="#5b6170" />
            <rect x="107" y="102" width="34" height="4" rx="2" fill="#4b5060" />
            <rect x="86" y="40" width="76" height="56" rx="3.5" fill="#22262f" />
            <rect x="90" y="44" width="68" height="45" rx="1.5" fill={screen} />
            <circle cx="124" cy="92.5" r="1" fill="#5b6170" />
            <Laptop x={4} big screen={screen}>{chaos ? <Alert at="translate(30 73)" /> : <Code at="translate(18 68)" />}</Laptop>
            {chaos ? <Alert at="translate(113 55) scale(1.2)" /> : <Tests at="translate(96 50) scale(1.2)" />}
          </>
        )}
        {kind === 'laptop' && <Laptop x={50} screen={screen}>{chaos ? <Alert at="translate(74 74)" /> : <Code at="translate(64 70)" />}</Laptop>}
      </svg>
    </div>
  );
}

/** A mug of coffee, 24 × 26. */
function Mug({ color, rim }: { color: string; rim: string }) {
  return (
    <svg width="24" height="26" viewBox="0 0 24 26" aria-hidden>
      <path d="M17 9 h2 a4.5 4.5 0 0 1 0 9 h-2" fill="none" stroke={color} strokeWidth="2.6" />
      <path d="M2 5 H17 V19 A5 5 0 0 1 12 24 H7 A5 5 0 0 1 2 19 Z" fill={color} />
      <rect x="2" y="12" width="15" height="3" fill="rgb(255 255 255 / 0.28)" />
      <ellipse cx="9.5" cy="5" rx="7.5" ry="1.9" fill={rim} />
      <ellipse cx="9.5" cy="5.3" rx="6" ry="1.3" fill="#5b3a21" />
      <rect x="4.5" y="8" width="2" height="12" rx="1" fill="rgb(255 255 255 / 0.4)" />
    </svg>
  );
}

function PiggyBank({ piggy, day }: { piggy: Piggy; day: boolean }) {
  const body = piggy.mood === 'happy' ? '#f7a8c4' : '#f3b8cc';
  return (
    <>
      <div data-testid="desk-piggy" data-mood={piggy.mood} style={abs({ left: 236, bottom: 50, width: 56, height: 44 })}>
        <svg width="56" height="44" viewBox="0 0 56 44" style={{ overflow: 'visible' }} aria-hidden>
          {piggy.mood === 'broken' ? (
            <>
              <path d="M7 24 q-7 -1 -4 -8 q3 -4 5 1" stroke="#d9719a" strokeWidth="2" fill="none" strokeLinecap="round" />
              <rect x="13" y="33" width="6" height="8" rx="2.5" fill="#e892b5" transform="rotate(-8 16 37)" />
              <path d="M26 12 A20 14 0 0 0 26 40 L22 35 L27 30 L22 25 L27 20 L22 16 Z" fill={body} />
              <ellipse cx="18" cy="20" rx="6" ry="4" fill="rgb(255 255 255 / 0.3)" />
              <g transform="translate(9 5) rotate(16 40 30)">
                <rect x="31" y="31" width="6" height="8" rx="2.5" fill="#e892b5" />
                <path d="M26 10 L23 14 L28 18 L23 23 L28 28 L23 33 L26 38 A20 14 0 0 0 26 10 Z" fill={body} />
                <path d="M31 12 L37 3 L40 14 Z" fill="#f48fb1" />
                <ellipse cx="46" cy="25" rx="6" ry="5.5" fill="#f48fb1" stroke="#e07fa3" strokeWidth="1" />
                <ellipse cx="44.3" cy="25" rx="1" ry="1.5" fill="#9c4f6e" />
                <ellipse cx="47.8" cy="25" rx="1" ry="1.5" fill="#9c4f6e" />
                <path d="M35.5 16 l4 4 M39.5 16 l-4 4" stroke="#2b2f38" strokeWidth="1.4" strokeLinecap="round" />
              </g>
              <polygon points="25,41 30,38 31,42" fill="#f3b8cc" />
              <polygon points="18,42 21,39 23,43" fill="#e892b5" />
              <polygon points="33,43 37,40 38,43" fill="#f7a8c4" />
            </>
          ) : (
            <>
              <path d="M7 22 q-7 -1 -4 -8 q3 -4 5 1" stroke="#d9719a" strokeWidth="2" fill="none" strokeLinecap="round" />
              <rect x="12" y="31" width="7" height="11" rx="3" fill="#e892b5" />
              <rect x="31" y="31" width="7" height="11" rx="3" fill="#e892b5" />
              <ellipse cx="26" cy="24" rx="20" ry="14" fill={body} />
              <ellipse cx="21" cy="18" rx="11" ry="5" fill="rgb(255 255 255 / 0.32)" />
              <path d="M31 12 L37 2 L40 14 Z" fill="#f48fb1" />
              <path d="M33 11 L36.5 5 L38.3 12 Z" fill="#e07fa3" />
              <rect x="17" y="9" width="12" height="3" rx="1.5" fill="#9c4f6e" />
              <ellipse cx="46" cy="25" rx="6.5" ry="6" fill="#f48fb1" stroke="#e07fa3" strokeWidth="1" />
              <ellipse cx="44.2" cy="25" rx="1" ry="1.6" fill="#9c4f6e" />
              <ellipse cx="47.8" cy="25" rx="1" ry="1.6" fill="#9c4f6e" />
              <circle cx="39" cy="25" r="2.4" fill="rgb(240 110 150 / 0.35)" />
              {piggy.mood === 'happy' ? (
                <>
                  <circle cx="38" cy="18" r="2.1" fill="#2b2f38" />
                  <circle cx="38.7" cy="17.3" r=".7" fill="#fff" />
                </>
              ) : (
                <>
                  <path d="M35.5 15.5 l4.5 -1.5" stroke="#2b2f38" strokeWidth="1.2" strokeLinecap="round" />
                  <path d="M36 19 q2 -2.5 4 0" stroke="#2b2f38" strokeWidth="1.4" fill="none" strokeLinecap="round" />
                  <path d="M39.5 21 q-1.6 2.6 0 3.6 q1.6 -1 0 -3.6 Z" fill="#7cc4ff" />
                </>
              )}
            </>
          )}
        </svg>
      </div>
      {Array.from({ length: piggy.coins }, (_, k) => (
        <span
          key={k}
          data-testid="desk-coin"
          style={abs({ left: 200 + (k < 8 ? 0 : 17), bottom: 50 + (k % 8) * 4, width: 16, height: 6, borderRadius: '50%', background: 'linear-gradient(180deg, #ffd96b, #f0b83a)', boxShadow: 'inset 0 -2px 0 #c9971f, 0 0 0 1px #a8790a' })}
        />
      ))}
      {piggy.mood === 'broken' && piggy.resetsAt && <ResetTag label="piggyBroken" resetsAt={piggy.resetsAt} day={day} style={{ right: 4, bottom: 14 }} />}
    </>
  );
}

/**
 * The desk scene: a desk that gets messier as the context fills up, with the weather scene's sky in the window
 * (day or night on the clock) and a piggy bank that empties with the account's 5-hour usage. The window, the
 * computer and the piggy bank stand on the right, clear of Claude's wide replies. Still with reduced motion.
 * Scene signals (spec 2026-12-10-scene-signals, redrawn in the scene review 0.11.12): the computer follows the
 * model, a mug per working subagent beside Claude's own (steaming with high effort), the desk phone rings while
 * Claude waits for you, a broom after a compaction, and a cold cache fogs the window.
 */
export function DeskScene({ view, now = defaultNow }: { view: SceneView; now?: () => Date }) {
  const stage = view.stage;
  const day = useDaytime(now);
  const paused = usePageHidden();
  const m = useMemo(() => deskModel(stage, day), [stage, day]);
  const piggy = piggyModel(view.usage);
  const computer = computerKind(view.model);
  const mugs = agentMugs(view.agents);
  const time = day ? 'day' : 'night';
  const sky = SKY[time][stage];
  const frame = day ? '#ffffff' : '#4a4560';
  const plant = m.wilted
    ? { leaf: day ? '#a3a24e' : '#4f4f2c', dark: day ? '#8a8a3c' : '#40401f', stem: day ? '#7d7a3a' : '#3d3c1e', turn: [-70, 18, 78] }
    : { leaf: day ? '#4caf50' : '#21582d', dark: day ? '#3b8f40' : '#1a4524', stem: day ? '#3b8f40' : '#1a4524', turn: [-28, 0, 28] };
  const cloud = CLOUD_COLOR[time][stage];
  const clouds = WINDOW_CLOUDS.slice(0, CLOUDS_AT[stage])
    .map(([x, y, rx, ry]) => `radial-gradient(ellipse ${rx}px ${ry}px at ${x}px ${y}px, ${cloud} 96%, transparent 100%)`)
    .join(', ');
  const steam = !m.chaos && (m.steam || view.effortHigh);
  // the back row first, so the front row and Claude's mug stand in front of it
  const agentOrder = mugs.map((spot, k) => ({ spot, k })).sort((a, b) => b.spot.row - a.spot.row);

  return (
    <div
      className="desk absolute inset-0 overflow-hidden"
      data-testid="desk-scene"
      data-stage={stage}
      data-time={time}
      data-paused={paused || undefined}
      data-agents={view.agents || undefined}
      data-model={view.model}
      data-waiting={view.waiting || undefined}
      data-compacting={view.compacting || undefined}
      style={{ backgroundImage: day ? 'linear-gradient(180deg, #efe6d8, #e4d8c6)' : 'linear-gradient(180deg, #2a2738, #221f2f)' }}
    >
      {/* the desk, the whole width: a front with a drawer, a wood top with grain */}
      <div style={abs({ left: 0, right: 0, bottom: 0, height: 46, background: day ? 'linear-gradient(180deg, #b0814f, #9c7046)' : 'linear-gradient(180deg, #45352a, #3a2c22)' })} />
      <div style={abs({ left: '58%', bottom: 9, width: 120, height: 26, borderRadius: 4, boxShadow: `inset 0 0 0 2px ${day ? 'rgb(80 50 25 / 0.35)' : 'rgb(0 0 0 / 0.35)'}` })} />
      <div style={abs({ left: 'calc(58% + 48px)', bottom: 19, width: 24, height: 6, borderRadius: 3, background: day ? '#d9c3a0' : '#7a6a58' })} />
      <div
        style={abs({
          left: 0,
          right: 0,
          bottom: 46,
          height: DESK_TOP - 46,
          background: day
            ? 'repeating-linear-gradient(90deg, rgb(120 80 40 / 0.07) 0 2px, transparent 2px 46px), linear-gradient(180deg, #d4a676, #c79a6a)'
            : 'repeating-linear-gradient(90deg, rgb(0 0 0 / 0.12) 0 2px, transparent 2px 46px), linear-gradient(180deg, #634c3b, #574232)',
        })}
      />
      <div style={abs({ left: 0, right: 0, bottom: 44, height: 4, background: day ? '#e2b98c' : '#6e5643' })} />
      {m.litter.map((l, k) =>
        l.kind === 'paper' ? (
          <span key={k} data-testid="desk-litter" style={abs({ left: `${l.left}%`, bottom: l.bottom, width: 42, height: 13, background: SHEET, transform: `skewX(-35deg) rotate(${l.turn / 4}deg)`, boxShadow: '0 1px 1px rgb(0 0 0 / 0.18)' })} />
        ) : l.kind === 'ball' ? (
          <Ball key={k} testid="desk-litter" left={`${l.left}%`} bottom={l.bottom} />
        ) : (
          <Pen key={k} testid="desk-litter" left={`${l.left}%`} bottom={l.bottom} width={22} color={l.color} turn={l.turn} />
        ),
      )}
      {/* the pizza box sits left of the group, pulled in so a phone still shows it */}
      {m.pizza && (
        <span data-testid="desk-pizza" style={abs({ left: `max(8px, calc(100% - ${16 + GROUP_W + 150}px))`, bottom: 46, width: 60, height: 11 })}>
          <span style={abs({ inset: 0, background: '#c8a06a', transform: 'skewX(-30deg)', boxShadow: 'inset 0 -2px 0 #a9824c, inset 0 2px 0 #dcbb8a' })} />
          <span style={abs({ left: 22, bottom: 3, width: 16, height: 5, borderRadius: 3, background: '#e63946', transform: 'skewX(-30deg)' })} />
        </span>
      )}

      <div data-testid="desk-group" style={abs({ right: 16, bottom: 0, width: GROUP_W, height: 260 })}>
        {/* window with the weather scene's sky; a cold cache fogs the glass */}
        <div
          data-testid="desk-window"
          style={abs({ left: 18, bottom: 162, width: 92, height: 72, boxSizing: 'border-box', border: `5px solid ${frame}`, borderRadius: 3, overflow: 'hidden', background: `linear-gradient(180deg, ${sky[0]}, ${sky[1]})`, boxShadow: '0 2px 4px rgb(0 0 0 / 0.18)' })}
        >
          {stage === 0 && day && <span style={abs({ left: 8, top: 6, width: 18, height: 18, borderRadius: '50%', background: '#ffd34d', boxShadow: '0 0 14px 4px rgb(255 211 77 / 0.5)' })} />}
          {stage === 0 && !day && (
            <>
              <span style={abs({ left: 58, top: 6, width: 14, height: 14, borderRadius: '50%', background: '#f2efdc', boxShadow: '0 0 10px 2px rgb(242 239 220 / 0.3)' })} />
              {Array.from({ length: 7 }, (_, k) => (
                <span key={k} style={abs({ left: 2 + Math.round(seeded(k + 3) * 56), top: 4 + Math.round(seeded(k + 11) * 52), width: 2, height: 2, borderRadius: '50%', background: '#fff' })} />
              ))}
            </>
          )}
          {clouds && <span data-testid="desk-clouds" className="dk-clouds" style={abs({ inset: 0, backgroundImage: clouds, backgroundRepeat: 'repeat-x', backgroundSize: '84px 64px' })} />}
          {stage >= 2 && (
            <span
              data-testid="desk-rain"
              className={stage === 2 ? 'dk-rain dk-rain-slow' : 'dk-rain'}
              style={abs({ left: 0, right: 0, bottom: 0, height: 54, backgroundImage: `repeating-linear-gradient(105deg, transparent 0 ${stage === 2 ? 9 : 5}px, rgb(210 225 255 / ${stage === 2 ? 0.45 : 0.7}) ${stage === 2 ? 9 : 5}px ${stage === 2 ? 10 : 6}px)`, backgroundSize: '40px 40px' })}
            />
          )}
          {m.chaos && (
            <>
              <span className="dk-flash" style={abs({ inset: 0, background: 'rgb(235 240 255 / 0.75)' })} />
              <span data-testid="desk-bolt" className="dk-flash" style={abs({ left: 34, top: 4, width: 16, height: 46, background: '#fff6b0', clipPath: 'polygon(55% 0, 20% 52%, 48% 52%, 30% 100%, 85% 40%, 56% 40%, 80% 0)' })} />
            </>
          )}
          <span style={abs({ left: 0, right: 0, top: 0, height: 10, background: 'linear-gradient(180deg, rgb(255 255 255 / 0.18), rgb(255 255 255 / 0))' })} />
          {/* static frosted glass with drips; no backdrop blur, which would redraw over the moving rain */}
          {view.cold && (
            <span data-testid="desk-fog" style={abs({ inset: 0 })}>
              <span
                style={abs({
                  inset: 0,
                  background:
                    'radial-gradient(ellipse 34px 26px at 0 0, rgb(255 255 255 / 0.95), rgb(255 255 255 / 0)), radial-gradient(ellipse 34px 26px at 100% 100%, rgb(255 255 255 / 0.9), rgb(255 255 255 / 0)), radial-gradient(ellipse 30px 22px at 100% 0, rgb(255 255 255 / 0.85), rgb(255 255 255 / 0)), rgb(222 231 240 / 0.78)',
                })}
              />
              {DRIPS.map(([x, y, h], k) => (
                <span key={k} style={abs({ left: x, top: y, width: 2, height: h, borderRadius: 1, background: 'linear-gradient(180deg, rgb(150 170 195 / 0), rgb(150 170 195 / 0.7))' })} />
              ))}
            </span>
          )}
          <span style={abs({ left: 39, top: 0, width: 4, height: '100%', background: frame })} />
          <span style={abs({ left: 0, top: 29, width: '100%', height: 4, background: frame })} />
        </div>

        {/* wall clock */}
        <div
          style={abs({
            right: 0,
            bottom: 200,
            width: 30,
            height: 30,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${day ? '#fff' : '#d9d6e6'} 0 10px, transparent 10.5px), repeating-conic-gradient(from -2deg, #2b2f38 0 4deg, ${day ? '#fff' : '#d9d6e6'} 4deg 30deg)`,
            boxShadow: '0 0 0 3px #2b2f38, 0 2px 4px 3px rgb(0 0 0 / 0.18)',
          })}
        >
          <span className={m.chaos ? 'dk-spin' : undefined} style={abs({ left: 14, top: 5, width: 2, height: 10, background: '#2b2f38', borderRadius: 1, transformOrigin: '50% 100%' })} />
          <span className={m.chaos ? 'dk-spin dk-spin-fast' : undefined} style={abs({ left: 14, top: 14, width: 2, height: 8, background: '#e63946', borderRadius: 1, transformOrigin: '50% 0', transform: 'rotate(110deg)' })} />
          <span style={abs({ left: 13, top: 13, width: 4, height: 4, borderRadius: '50%', background: '#2b2f38' })} />
        </div>

        {/* window sill and, at night, the lamp's light */}
        <span style={abs({ left: 12, bottom: 155, width: 104, height: 8, borderRadius: 2, background: day ? '#f3eee6' : '#5a5472', boxShadow: '0 2px 2px rgb(0 0 0 / 0.18)' })} />
        {!day && <span className={m.chaos ? 'dk-blink' : undefined} style={abs({ left: 26, bottom: 60, width: 92, height: 62, background: 'linear-gradient(180deg, rgb(255 220 130 / 0.45), rgb(255 220 130 / 0))', clipPath: 'polygon(30% 0, 46% 0, 100% 100%, 0 100%)' })} />}

        {/* lamp */}
        <span className={m.chaos ? 'dk-blink' : undefined} style={abs({ left: 0, bottom: 76, width: 62, height: 64 })}>
          <svg width="62" height="64" viewBox="0 0 62 64" aria-hidden>
            <ellipse cx="15" cy="60.5" rx="13" ry="3.5" fill="#2f333d" />
            <rect x="5" y="56" width="20" height="4" rx="2" fill="#3b3f4a" />
            <path d="M15 56 L22 30 L42 16" fill="none" stroke="#3b3f4a" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="22" cy="30" r="3" fill="#2f333d" />
            <circle cx="42" cy="16" r="2.6" fill="#2f333d" />
            <g transform="rotate(32 46 16)">
              <path d="M40 6 H52 L60 24 H32 Z" fill={day ? '#e0a400' : '#f0b429'} />
              <path d="M40 6 H52 L53 9 H39 Z" fill="rgb(0 0 0 / 0.15)" />
              <ellipse cx="46" cy="24" rx="14" ry="2.6" fill="#fff3bf" />
            </g>
          </svg>
        </span>

        {/* plant: green, then wilted */}
        <span data-testid="desk-plant" data-wilted={m.wilted || undefined} style={abs({ left: 48, bottom: 76, width: 30, height: 52 })}>
          <svg width="30" height="52" viewBox="0 0 30 52" aria-hidden>
            <path d="M15 34 Q14 22 15 10" stroke={plant.stem} strokeWidth="1.6" fill="none" />
            <ellipse cx="15" cy="13" rx="4.5" ry="11" fill={plant.leaf} transform={`rotate(${plant.turn[1]} 15 32)`} />
            <ellipse cx="15" cy="17" rx="4.5" ry="10" fill={plant.dark} transform={`rotate(${plant.turn[0]} 15 32)`} />
            <ellipse cx="15" cy="17" rx="4.5" ry="10" fill={plant.dark} transform={`rotate(${plant.turn[2]} 15 32)`} />
            <path d="M5 32 H25 L22.5 51 H7.5 Z" fill="#c0673f" />
            <rect x="3.5" y="30" width="23" height="6" rx="1.5" fill="#d17a50" />
            <rect x="9" y="38" width="2" height="10" rx="1" fill="rgb(255 255 255 / 0.18)" />
          </svg>
        </span>

        <Computer kind={computer} chaos={m.chaos} day={day} />

        {NOTES.slice(0, m.notes).map(([x, b], k) => (
          <span
            key={k}
            data-testid="desk-note"
            className={m.chaos && k % 3 === 1 ? 'dk-fall' : undefined}
            style={abs({
              left: x,
              bottom: b,
              width: 20,
              height: 20,
              background: `linear-gradient(180deg, rgb(0 0 0 / 0.08) 0 4px, transparent 4px), linear-gradient(315deg, rgb(0 0 0 / 0.14) 0 4px, ${NOTE_COLORS[k % 4]} 4px)`,
              borderRadius: '1px 1px 6px 1px',
              transform: `rotate(${Math.round((seeded(k + 20) - 0.5) * 18)}deg)`,
              boxShadow: '0 1px 2px rgb(0 0 0 / 0.22)',
              animationDelay: `-${k}s`,
            })}
          />
        ))}

        {/* the last stage: smoke from the screens, the coffee spilled */}
        {m.chaos &&
          SMOKE[computer].flatMap(([x, b], j) =>
            [0, 1, 2].map((k) => (
              <span key={`${j}-${k}`} className="dk-smoke" style={abs({ left: x - 18 + k * 12, bottom: b, width: 12, height: 12, borderRadius: '50%', background: 'rgb(120 120 130 / 0.6)', animationDelay: `-${(k * 0.9 + j * 0.4).toFixed(1)}s` })} />
            )),
          )}
        {m.chaos && <span data-testid="desk-spill" style={abs({ left: 40, bottom: 48, width: 58, height: 10, borderRadius: '50%', background: 'radial-gradient(ellipse at 40% 40%, rgb(120 72 32 / 0.95), rgb(80 46 18 / 0.9))' })} />}

        {/* at the back of the desk, behind the mugs: a red box from stage 1 */}
        {m.papers && <span style={abs({ left: -56, bottom: 76, width: 30, height: 16, background: 'linear-gradient(180deg, #d64533 0 5px, #b83224 5px)', borderRadius: 2, boxShadow: '0 1px 2px rgb(0 0 0 / 0.25)' })} />}

        {/* one mug per working subagent, in a row left of Claude's (a second row behind after six) */}
        {agentOrder.map(({ spot, k }) => (
          <span
            key={k}
            data-testid="scene-agent"
            data-row={spot.row}
            style={abs({ left: spot.left, bottom: spot.bottom, width: 24, height: 26, transform: 'scale(0.88)', transformOrigin: 'center bottom' })}
          >
            <Mug color={MUG_COLORS[k % MUG_COLORS.length]} rim="#f5efe6" />
            <span className="dk-steam" style={abs({ left: 8, bottom: 24, width: 3, height: 9, borderRadius: 2, background: 'rgb(255 255 255 / 0.65)', animationDelay: `-${(seeded(k + 300) * 2.4).toFixed(2)}s` })} />
          </span>
        ))}

        {/* Claude's own mug: steam while the desk is tidy (three wisps on high effort), tipped over in the last stage */}
        <span
          data-testid="desk-mug"
          data-spilled={m.chaos || undefined}
          style={abs(
            m.chaos
              ? { left: CLAUDE_MUG.left + 2, bottom: CLAUDE_MUG.bottom - 4, width: 24, height: 26, transform: 'rotate(-96deg)' }
              : { left: CLAUDE_MUG.left, bottom: CLAUDE_MUG.bottom, width: 24, height: 26, transform: 'scale(1.12)', transformOrigin: 'left bottom' },
          )}
        >
          <Mug color="#3a86ff" rim="#e8f0ff" />
          {steam &&
            Array.from({ length: view.effortHigh ? 3 : 2 }, (_, k) => (
              <span key={k} data-testid="desk-steam" className="dk-steam" style={abs({ left: 3 + k * 5, bottom: 24, width: 3, height: 10, borderRadius: 2, background: 'rgb(255 255 255 / 0.75)', animationDelay: `-${k * 0.8}s` })} />
            ))}
        </span>

        {/* the mess on the desk */}
        {m.papers && <span style={abs({ left: 104, bottom: 50, width: 42, height: 13, background: SHEET, transform: 'skewX(-35deg) rotate(-4deg)', boxShadow: '0 1px 1px rgb(0 0 0 / 0.18)' })} />}
        {m.pens && (
          <>
            <span style={abs({ left: 176, bottom: 50, width: 46, height: 12, background: SHEET, transform: 'skewX(-35deg) rotate(6deg)', boxShadow: '0 1px 1px rgb(0 0 0 / 0.18)' })} />
            <Ball left={-14} bottom={64} />
            <Ball left={180} bottom={66} />
            <Pen left={196} bottom={64} width={24} color="#2b6cb0" turn={-14} />
            <Pen left={200} bottom={58} width={22} color="#e63946" turn={8} />
            {/* a pen holder where the second mug was (a mug now means a subagent) */}
            <span data-testid="desk-penholder" style={abs({ left: 70, bottom: 76, width: 13, height: 34 })}>
              <span style={abs({ left: 2, bottom: 16, width: 2, height: 16, background: '#2b6cb0', transform: 'rotate(-10deg)' })} />
              <span style={abs({ left: 7, bottom: 16, width: 2, height: 18, background: '#e63946', transform: 'rotate(6deg)' })} />
              <span style={abs({ left: 0, bottom: 0, width: 13, height: 18, background: 'repeating-linear-gradient(90deg, #6b7280 0 2px, #8d99ae 2px 4px)', borderRadius: '2px 2px 3px 3px' })} />
            </span>
          </>
        )}
        {m.stack && (
          <>
            <span style={abs({ left: 254, bottom: 76, width: 28, height: 48, background: 'repeating-linear-gradient(180deg, #fafafa 0 3px, #d7d7d7 3px 4px)', transform: 'rotate(6deg)', transformOrigin: 'bottom', boxShadow: '1px 1px 2px rgb(0 0 0 / 0.2)' })} />
            <Ball left={-40} bottom={60} />
            <Ball left={172} bottom={54} />
            <Ball left={152} bottom={72} />
            <span style={abs({ left: 128, bottom: 50, width: 9, height: 16, background: 'linear-gradient(90deg, #16a34a, #22c55e 50%, #16a34a)', borderRadius: 2, boxShadow: 'inset 0 3px 0 #b0b4bb' })} />
          </>
        )}
        {m.chaos && (
          <>
            {[0, 1, 2, 3].map((k) => (
              <span key={k} className="dk-fly" style={abs({ left: 30 + k * 40, bottom: 70, width: 18, height: 13, background: SHEET, boxShadow: '0 1px 2px rgb(0 0 0 / 0.2)', animationDelay: `-${(k * 1.25).toFixed(2)}s` })} />
            ))}
            <div data-testid="desk-cat" style={abs({ left: 146, bottom: 50, width: 46, height: 40 })}>
              <span className="dk-wag" style={abs({ left: 4, bottom: 4, width: 4, height: 22, background: '#2b2f38', borderRadius: 3 })} />
              <svg width="46" height="40" viewBox="0 0 46 40" style={abs({ left: 0, top: 0 })} aria-hidden>
                <path d="M7 40 C5 28 11 18 21 18 C29 18 33 26 33 34 V40 Z" fill="#2b2f38" />
                <path d="M24 8 L25 0 L31 6 Z" fill="#2b2f38" />
                <path d="M33 6 L39 0 L39 9 Z" fill="#2b2f38" />
                <circle cx="31" cy="14" r="9" fill="#2b2f38" />
                <path d="M25.5 6 L26 2.5 L29 5.5 Z" fill="#e88fb2" />
                <ellipse cx="35" cy="13" rx="2" ry="2.3" fill="#ffd34d" />
                <ellipse cx="35.3" cy="13" rx=".6" ry="1.9" fill="#14161c" />
                <circle cx="39.6" cy="17" r="1.1" fill="#e88fb2" />
                <path d="M37 18.5 l8 -1.5 M37 19.5 l8 1" stroke="#9aa1b2" strokeWidth=".6" />
                <ellipse cx="27" cy="39" rx="4.5" ry="1.6" fill="#3b3f4a" />
              </svg>
            </div>
          </>
        )}

        {piggy && <PiggyBank piggy={piggy} day={day} />}

        {view.waiting && (
          <>
            <span data-testid="desk-phone" className="scx-ring" style={abs({ left: 90, bottom: 50, width: 30, height: 16 })}>
              <span style={abs({ left: 0, bottom: 0, width: 30, height: 10, borderRadius: 4, background: '#e63946' })} />
              <span style={abs({ left: 9, bottom: 3, width: 12, height: 4, borderRadius: 2, background: '#b91c1c' })} />
              <span style={abs({ left: 2, bottom: 9, width: 26, height: 6, borderRadius: '6px 6px 2px 2px', background: '#b91c1c' })} />
            </span>
            <AskBubble style={{ left: 118, bottom: 70 }} />
          </>
        )}
      </div>

      {view.compacting && <Sweep kind="broom" bottom={48} />}
      <SceneOverlays view={view} />
    </div>
  );
}
