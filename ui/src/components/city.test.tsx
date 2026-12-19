import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { cityModel, specialBlock, travelWidth } from './city';
import { CityScene } from './CityScene';
import { sceneStage, sceneView, usageLevel, USED_AT_STAGE, type SceneStage, type SceneView } from './scene';
import { LangProvider } from '../i18n';

const v = (pct: number, over: Partial<SceneView> = {}) => sceneView({ stage: sceneStage(pct), ...over });
const part = (stage: SceneStage) => ({ stage, used: USED_AT_STAGE[stage], level: usageLevel(stage), resetsAt: '2026-12-07T15:00:00.000Z' });

const at = (h: number) => () => new Date(2026, 11, 7, h, 30);

describe('city model', () => {
  it('grows with the context: more buildings, vehicles and people at each stage', () => {
    const models = ([0, 1, 2, 3, 4] as const).map((s) => cityModel(s, true, 3));
    for (let s = 1; s < 5; s++) {
      expect(models[s].buildings.length).toBeGreaterThan(models[s - 1].buildings.length);
      expect(models[s].vehicles.length).toBeGreaterThan(models[s - 1].vehicles.length);
    }
    expect(models[0].vehicles).toHaveLength(3); // one car per block, one lane
    expect(models[0].people).toHaveLength(0);
    expect(models[2].people).toHaveLength(0);
    expect(models[3].people.length).toBeGreaterThan(0);
    expect(models[4].people.length).toBeGreaterThan(models[3].people.length);
  });

  it('keeps the one-off pieces to their stage: crane at 65%, smog at 80%, invasion and plane at 90%', () => {
    const m = (pct: number) => cityModel(sceneStage(pct), true, 3);
    expect(m(70).crane).toBe(true);
    expect(m(85).crane).toBe(false);
    expect(m(85).smog).toBe(true);
    expect(m(85).heli).toBe(true);
    expect(m(85).invasion).toBe(false);
    expect(m(85).plane).toBe(false);
    expect(m(95).invasion).toBe(true);
    expect(m(95).plane).toBe(true);
    expect(m(95).heli).toBe(true);
  });

  it('has one bus per twelve vehicles of the forward lane only, and motorcycles from 65%', () => {
    for (const stage of [1, 2, 3, 4] as const) {
      const v = cityModel(stage, true, 3).vehicles;
      const buses = v.filter((x) => x.kind === 'bus');
      expect(buses.every((b) => b.forward)).toBe(true);
      expect(buses.length).toBeLessThanOrEqual(Math.ceil(v.filter((x) => x.forward).length / 12));
    }
    expect(cityModel(1, true, 3).vehicles.some((x) => x.kind === 'moto')).toBe(false);
    expect(cityModel(2, true, 3).vehicles.some((x) => x.kind === 'moto')).toBe(true);
  });

  it('vehicles of a lane share one speed and are evenly spaced, so none drives over another', () => {
    const m = cityModel(4, true, 4);
    for (const forward of [true, false]) {
      const lane = m.vehicles.filter((v) => v.forward === forward);
      expect(new Set(lane.map((v) => v.duration)).size).toBe(1);
      const gap = (travelWidth(4) / lane.length) * 1;
      expect(gap).toBeGreaterThan(54); // longer than a bus
    }
  });

  it('at night about half the windows are dark and some go on and off; by day none', () => {
    const night = cityModel(3, false, 2).buildings.flatMap((b) => b.dark);
    expect(night.length).toBeGreaterThan(0);
    expect(night.some((w) => w.flick)).toBe(true);
    expect(cityModel(3, true, 2).buildings.every((b) => b.dark.length === 0)).toBe(true);
  });
});

describe('the block of the one-off pieces', () => {
  it('sits towards the right, in the last block wholly on screen, mirrored like its buildings', () => {
    expect(specialBlock(1)).toEqual({ block: 0, mirror: false });
    expect(specialBlock(2)).toEqual({ block: 0, mirror: false });
    expect(specialBlock(3)).toEqual({ block: 1, mirror: true });
    expect(specialBlock(7)).toEqual({ block: 5, mirror: true });
    expect(specialBlock(8)).toEqual({ block: 6, mirror: false });
    expect(cityModel(4, true, 7).special).toEqual({ block: 5, mirror: true });
  });
});

describe('CityScene', () => {
  it('a village by day: houses and a car, no invasion', () => {
    render(<CityScene view={v(10)} now={at(10)} />);
    const scene = screen.getByTestId('city-scene');
    expect(scene).toHaveAttribute('data-stage', '0');
    expect(scene).toHaveAttribute('data-time', 'day');
    expect(screen.getAllByTestId('city-house').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('city-car').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('city-ufo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('city-person')).not.toBeInTheDocument();
  });

  it('the invasion at 90%: UFO, alien, monster, screen, plane, helicopter and people running', () => {
    render(<CityScene view={v(95)} now={at(22)} />);
    expect(screen.getByTestId('city-scene')).toHaveAttribute('data-time', 'night');
    for (const id of ['city-ufo', 'city-alien', 'city-monster', 'city-screen', 'city-plane', 'city-heli']) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.getAllByTestId('city-person').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('city-moto').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('city-flick').length).toBeGreaterThan(0);
  });
});

describe('CityScene signals', () => {
  it('a drone per agent, the blimp sized by the model with lights on high effort, a bell while waiting, the street sweeper', () => {
    render(<CityScene view={v(10, { agents: 2, model: 'haiku', effortHigh: true, waiting: true, compacting: true })} now={at(10)} />);
    expect(screen.getAllByTestId('scene-agent')).toHaveLength(2);
    expect(screen.getByTestId('city-blimp')).toHaveAttribute('data-scale', '0.72');
    expect(screen.getAllByTestId('city-blimp-light')).toHaveLength(3);
    expect(screen.getByTestId('city-bell')).toBeInTheDocument();
    expect(screen.getByTestId('scene-sweep')).toHaveAttribute('data-kind', 'truck');
  });

  it('each agent is a quadcopter with four rotors and a hanging parcel, up to eleven', () => {
    render(<CityScene view={v(10, { agents: 11 })} now={at(10)} />);
    const drones = screen.getAllByTestId('scene-agent');
    expect(drones).toHaveLength(11);
    for (const d of drones) {
      expect(d).toHaveClass('scx-cross');
      expect(d.querySelectorAll('.cy-rotor')).toHaveLength(4);
      expect(d.querySelector('[data-testid="city-drone-rotors"]')).toHaveClass('cy-rotors');
      expect(d.querySelector('[data-testid="city-drone-parcel"]')).toHaveClass('cy-sway');
    }
  });

  it('no drones while no agent works', () => {
    render(<CityScene view={v(10)} now={at(10)} />);
    expect(screen.queryByTestId('scene-agent')).not.toBeInTheDocument();
    expect(screen.queryByTestId('city-drone')).not.toBeInTheDocument();
  });

  it('a cold cache dims the city, snows over it and lays snow on the sidewalk', () => {
    render(<CityScene view={v(10, { cold: true })} now={at(10)} />);
    expect(screen.getByTestId('scene-cold')).toBeInTheDocument();
    expect(screen.getByTestId('scene-snow')).toBeInTheDocument();
    expect(screen.getByTestId('city-snow-sidewalk')).toBeInTheDocument();
  });

  it('no snow while the cache is warm', () => {
    render(<CityScene view={v(10)} now={at(10)} />);
    for (const id of ['scene-cold', 'scene-snow', 'city-snow-sidewalk']) expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });

  it('Fable is drawn as Opus: the big blimp', () => {
    render(<CityScene view={v(10, { model: 'fable' })} now={at(10)} />);
    expect(screen.getByTestId('city-blimp')).toHaveAttribute('data-scale', '1.35');
  });

  it('the water tower empties with the usage stage and says when the window starts again', () => {
    render(
      <LangProvider lang="en">
        <CityScene view={v(10, { usage: part(4) })} now={at(10)} />
      </LangProvider>,
    );
    expect(screen.getByTestId('city-water-tower')).toHaveAttribute('data-stage', '4');
    expect(screen.getByTestId('scene-reset-tag')).toHaveTextContent(/^empty · back at /);
  });
});
