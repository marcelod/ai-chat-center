import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ClaudeCodeProvider } from '../../src/hub/provider.js';
import { linkContinuations } from '../../src/hub/continuations.js';
import { getRegistration, listRegistrations, markDisconnected, markRemoved, register, updateRegistration } from '../../src/core/registry.js';
import { getDisplayName, setDisplayName } from '../../src/core/names.js';
import { isPinned, setPinned } from '../../src/core/pins.js';
import { getBackground, readBackgroundImage, saveBackgroundImage, setBackground } from '../../src/core/background.js';
import { resetResumeStates, resumeView, startResume, noteResumeCopy, RESUME_WAIT_MS } from '../../src/hub/resumeState.js';
import { PROTOCOL, VERSION } from '../../src/core/version.js';
import type { LiveSession } from '../../src/shared/types.js';
import { tmpDir } from '../helpers/tmp.js';
import { fakePng } from '../helpers/png.js';

// Real case of 2026-12-08: the old conversation 9b47a6a6-…, resumed from the app, continued in the copy 12d07505-….
const OLD = '9b47a6a6-0000-4000-8000-000000000001';
const COPY = '12d07505-0000-4000-8000-000000000002';

let dir: string;
let transcript: string;
beforeEach(() => {
  dir = tmpDir('acc-cont-');
  process.env.AI_CHAT_CENTER_HOME = dir;
  transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, '');
  resetResumeStates();
});

const reg = (sid: string) => register({ sessionId: sid, transcriptPath: transcript, cwd: '/home/u/proj', pid: 1, version: VERSION, protocol: PROTOCOL });
const live = (o: Partial<LiveSession> = {}): LiveSession => ({ pid: 1, cwd: '/home/u/proj', kind: 'background', sessionId: COPY, name: 'nm', status: 'idle', ...o });

async function endedOldWithCopyPending() {
  await reg(OLD);
  await markDisconnected(OLD, 'clear');
  await updateRegistration(OLD, { continuedAs: COPY.slice(0, 8) });
}

describe('linkContinuations', () => {
  it('waits while the copy has not registered', async () => {
    await endedOldWithCopyPending();
    const regs = await listRegistrations();
    expect(await linkContinuations(regs)).toBe(regs);
    expect((await getRegistration(OLD))?.continuedAs).toBe('12d07505');
  });

  it('once the copy registers: records its full id, carries the name and background, moves the pin, ends the resume', async () => {
    await endedOldWithCopyPending();
    await setDisplayName(OLD, 'SkyTriggerNice Coletor');
    await setBackground(OLD, { kind: 'scene', value: 'aquarium' });
    await setPinned(OLD, true);
    startResume(OLD);
    noteResumeCopy(OLD, '12d07505');
    await reg(COPY);
    const out = await linkContinuations(await listRegistrations());
    expect(out.find((r) => r.sessionId === OLD)?.continuedAs).toBe(COPY);
    expect((await getRegistration(OLD))?.continuedAs).toBe(COPY);
    expect(await getDisplayName(COPY)).toBe('SkyTriggerNice Coletor');
    expect(await getDisplayName(OLD)).toBe('SkyTriggerNice Coletor');
    expect(await getBackground(COPY)).toEqual({ kind: 'scene', value: 'aquarium' });
    expect(await isPinned(COPY)).toBe(true);
    expect(await isPinned(OLD)).toBe(false);
    expect(resumeView(OLD, null)).toEqual({});
  });

  it('a background image is saved again under the copy; what the copy already has is kept', async () => {
    await endedOldWithCopyPending();
    await saveBackgroundImage(OLD, fakePng(4, 4));
    await setDisplayName(OLD, 'old name');
    await reg(COPY);
    await setDisplayName(COPY, 'own name');
    await linkContinuations(await listRegistrations());
    const bg = await getBackground(COPY);
    expect(bg?.kind).toBe('image');
    expect(bg?.kind === 'image' && bg.file.startsWith(`${COPY}-`)).toBe(true);
    expect((await readBackgroundImage(COPY))?.data.equals(fakePng(4, 4))).toBe(true);
    expect(await getDisplayName(COPY)).toBe('own name');
  });

  it('nothing to link when the old session came back by itself, or the copy was removed', async () => {
    await endedOldWithCopyPending();
    await reg(COPY);
    await markRemoved(COPY);
    await linkContinuations(await listRegistrations());
    expect((await getRegistration(OLD))?.continuedAs).toBe('12d07505');
  });

  it('two builds at once link once', async () => {
    await endedOldWithCopyPending();
    await setPinned(OLD, true);
    await reg(COPY);
    const regs = await listRegistrations();
    await Promise.all([linkContinuations(regs), linkContinuations(regs)]);
    expect((await getRegistration(OLD))?.continuedAs).toBe(COPY);
    expect(await isPinned(COPY)).toBe(true);
  });
});

describe('provider: a resume that continued in a copy', () => {
  it('the old conversation shows where it continued, the copy where it came from; no 60 s error', async () => {
    let t = Date.now();
    await endedOldWithCopyPending();
    startResume(OLD, t);
    noteResumeCopy(OLD, '12d07505');
    const p = new ClaudeCodeProvider(async () => [live()], { now: () => t, isAlive: () => true });
    let r = await p.listSessions();
    expect(r.connected.find((s) => s.sessionId === OLD)).toMatchObject({ state: 'disconnected', resuming: true });
    expect(r.connected.find((s) => s.sessionId === OLD)?.continuedAs).toBeUndefined();
    await reg(COPY);
    t += RESUME_WAIT_MS + 1000;
    p.invalidateSessions();
    r = await p.listSessions();
    const old = r.connected.find((s) => s.sessionId === OLD)!;
    expect(old.continuedAs).toBe(COPY);
    expect(old.resuming).toBeUndefined();
    expect(old.resumeError).toBeUndefined();
    expect(r.connected.find((s) => s.sessionId === COPY)?.continuedFrom).toBe(OLD);
  });

  it('a copy that never connects: the error says a copy was started', async () => {
    const t = Date.now();
    await endedOldWithCopyPending();
    startResume(OLD, t);
    noteResumeCopy(OLD, '12d07505');
    expect(resumeView(OLD, null, t + RESUME_WAIT_MS + 1).resumeError).toMatch(/copy of the conversation \(12d07505\)/);
  });

  it('no link shown once the copy is removed from the app', async () => {
    await endedOldWithCopyPending();
    await reg(COPY);
    const p = new ClaudeCodeProvider(async () => [live()], { isAlive: () => true });
    expect((await p.listSessions()).connected.find((s) => s.sessionId === OLD)?.continuedAs).toBe(COPY);
    await markRemoved(COPY);
    p.invalidateSessions();
    expect((await p.listSessions()).connected.find((s) => s.sessionId === OLD)?.continuedAs).toBeUndefined();
  });
});
