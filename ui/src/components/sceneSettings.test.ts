import { beforeEach, describe, expect, it } from 'vitest';
import {
  defaultSceneSettings,
  defaultTuning,
  parseSceneSettings,
  parseTuning,
  readSceneSettings,
  saveSceneSettings,
  tuningOf,
  validLimits,
  withSame,
  withTuning,
} from './sceneSettings';

beforeEach(() => localStorage.clear());

describe('scene settings', () => {
  it('defaults: the same settings in every scene, every driver on, today\'s context stages, every reaction on', () => {
    const d = defaultSceneSettings();
    expect(d.same).toBe(true);
    expect(d.shared).toEqual({ drivers: { context: true, agents: true, usage: true }, context: [45, 65, 80, 90], usage: [25, 50, 85, 100] });
    expect(Object.values(d.reactions).every(Boolean)).toBe(true);
    expect(tuningOf(d, 'desk')).toBe(d.shared);
  });

  it('limits are four whole numbers from 1 to 100, each above the one before', () => {
    expect(validLimits([1, 2, 3, 100])).toBe(true);
    for (const bad of [[45, 45, 80, 90], [0, 10, 20, 30], [10, 20, 30, 101], [10, 20, 30], [10, 20.5, 30, 40], 'x', null]) expect(validLimits(bad)).toBe(false);
  });

  it('a stored tuning is read field by field; no driver at all means context', () => {
    expect(parseTuning({ drivers: { context: false, agents: false, usage: false } }).drivers).toEqual({ context: true, agents: false, usage: false });
    expect(parseTuning({ context: [50, 60, 70, 80], usage: [90, 80, 70, 60] })).toMatchObject({ context: [50, 60, 70, 80], usage: [25, 50, 85, 100] });
    expect(parseTuning('nonsense')).toEqual(defaultTuning());
  });

  it('unreadable settings fall back to the defaults, a field at a time', () => {
    expect(parseSceneSettings(null)).toEqual(defaultSceneSettings());
    const s = parseSceneSettings({ same: false, reactions: { cold: false, queue: 'no' }, perScene: { city: { drivers: { agents: false } } } });
    expect(s.same).toBe(false);
    expect(s.reactions).toMatchObject({ cold: false, queue: true });
    expect(s.perScene.city.drivers).toEqual({ context: true, agents: false, usage: true });
    expect(s.perScene.desk).toEqual(defaultTuning());
  });

  it('per scene: turning "same" off copies the shared tuning to every scene; on keeps the scene on screen', () => {
    let s = withTuning(defaultSceneSettings(), 'desk', { ...defaultTuning(), context: [10, 20, 30, 40] });
    expect(s.shared.context).toEqual([10, 20, 30, 40]);
    s = withSame(s, false, 'desk');
    expect(s.perScene.city.context).toEqual([10, 20, 30, 40]);
    s = withTuning(s, 'city', { ...tuningOf(s, 'city'), context: [50, 60, 70, 80] });
    expect(tuningOf(s, 'city').context).toEqual([50, 60, 70, 80]);
    expect(tuningOf(s, 'desk').context).toEqual([10, 20, 30, 40]);
    s = withSame(s, true, 'city');
    expect(tuningOf(s, 'weather').context).toEqual([50, 60, 70, 80]);
  });

  it('are kept in the browser and read back', () => {
    const s = withSame(defaultSceneSettings(), false, 'desk');
    saveSceneSettings(s);
    expect(readSceneSettings()).toEqual(s);
    localStorage.setItem('acc.sceneSettings', '{not json');
    expect(readSceneSettings()).toEqual(defaultSceneSettings());
  });
});
