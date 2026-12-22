import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, PendingQuestion } from '@shared/types';
import { LangProvider } from './i18n';
import { FakeRecognition, installSpeech, installSynth, type FakeSynth } from './speechMock';
import { MAX_SILENT_LISTENS, NO_SPEECH_MS, SEND_PAUSE_MS, useVoiceCall, type CallSession } from './useVoiceCall';

let undo: (() => void) | undefined;
let synth: FakeSynth;
beforeEach(() => {
  vi.useFakeTimers();
  undo = installSpeech();
  synth = installSynth();
});
afterEach(() => {
  undo?.();
  vi.useRealTimers();
});

const wrapper = ({ children }: { children: ReactNode }) => <LangProvider lang="en">{children}</LangProvider>;
const user = (id: string, text = 'hi'): ChatEvent => ({ kind: 'user', id, ts: new Date().toISOString(), text, origin: 'app' });
const assistant = (id: string, text: string): ChatEvent => ({ kind: 'assistant', id, ts: new Date().toISOString(), text });
const question: PendingQuestion = {
  toolUseId: 'tu1',
  createdAt: new Date().toISOString(),
  questions: [{ question: 'Commit now?', options: [{ label: 'Yes, commit' }, { label: 'Not yet' }] }],
};

function mount(initial: Partial<CallSession> = {}, opts: { failSend?: boolean } = {}) {
  const onSend = vi.fn((_: string) => (opts.failSend ? Promise.reject(new Error('409')) : Promise.resolve()));
  const onAnswer = vi.fn((_id: string, _a: Record<string, string>) => Promise.resolve());
  const onSendFailed = vi.fn();
  const base: CallSession = { state: 'idle', queued: 0, events: [user('u0'), assistant('a0', 'Earlier reply.')], ...initial };
  const view = renderHook(({ s }) => useVoiceCall({ session: s, onSend, onAnswer, onSendFailed }), { wrapper, initialProps: { s: base } });
  const update = (patch: Partial<CallSession>) => {
    Object.assign(base, patch);
    view.rerender({ s: { ...base } });
  };
  return { ...view, onSend, onAnswer, onSendFailed, update };
}

/** Lets the promises of the loop settle (speech done, send resolved). */
const flush = () => act(async () => {});
/** Reads the current speech to the end. */
const finishSpeech = async () => {
  act(() => synth.finish());
  await flush();
};

/** Start the call and get past the greeting: listening. */
async function started(initial: Partial<CallSession> = {}, opts: { failSend?: boolean } = {}) {
  const m = mount(initial, opts);
  act(() => m.result.current.start());
  expect(synth.saying).toBe('Go ahead.');
  await finishSpeech();
  return m;
}

/** Say something and let the pause send it. */
async function speakAndSend(text: string) {
  act(() => FakeRecognition.last.say([text, true]));
  act(() => vi.advanceTimersByTime(SEND_PAUSE_MS));
  await flush();
}

describe('useVoiceCall', () => {
  it('is supported only with both speech recognition and synthesis', () => {
    expect(mount().result.current.supported).toBe(true);
    vi.unstubAllGlobals();
    undo = installSpeech();
    expect(mount().result.current.supported).toBe(false);
  });

  it('greets, then listens in the app language and shows the words heard', async () => {
    const { result } = await started();
    expect(result.current.active).toBe(true);
    expect(result.current.phase).toBe('listening');
    expect(FakeRecognition.last).toMatchObject({ started: true, lang: 'en-US', continuous: true });
    act(() => FakeRecognition.last.say(['review the', false]));
    expect(result.current.heard).toBe('review the');
  });

  it('runs a whole turn: pause sends, busy then idle, the reply is read, then it listens again', async () => {
    const { result, onSend, update } = await started();
    act(() => FakeRecognition.last.say(['review the footer', true]));
    act(() => vi.advanceTimersByTime(SEND_PAUSE_MS - 100));
    expect(onSend).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(100));
    await flush();
    expect(onSend).toHaveBeenCalledWith('review the footer');
    expect(FakeRecognition.last.aborted).toBe(true);
    expect(result.current.phase).toBe('working');

    update({ state: 'busy', events: [user('u0'), assistant('a0', 'Earlier reply.'), user('u1', 'review the footer')] });
    expect(result.current.phase).toBe('working');
    update({ events: [user('u0'), assistant('a0', 'Earlier reply.'), user('u1'), assistant('a1', 'Looking.'), assistant('a2', 'The footer is **fine**.\n\n```\ncode\n```')] });
    update({ state: 'idle' });
    expect(result.current.phase).toBe('speaking');
    expect(synth.saying).toBe('The footer is fine. There is a code block, see the screen.');

    const before = FakeRecognition.instances.length;
    await finishSpeech();
    expect(result.current.phase).toBe('listening');
    expect(FakeRecognition.instances.length).toBe(before + 1);
    expect(FakeRecognition.last.started).toBe(true);
  });

  it('a new interim word restarts the pause', async () => {
    const { onSend } = await started();
    act(() => FakeRecognition.last.say(['one', true]));
    act(() => vi.advanceTimersByTime(SEND_PAUSE_MS - 200));
    act(() => FakeRecognition.last.say(['one', true], [' two', false]));
    act(() => vi.advanceTimersByTime(SEND_PAUSE_MS));
    expect(onSend).not.toHaveBeenCalled();
    act(() => FakeRecognition.last.say(['one', true], [' two', true]));
    act(() => vi.advanceTimersByTime(SEND_PAUSE_MS));
    await flush();
    expect(onSend).toHaveBeenCalledWith('one two');
  });

  it('finishes a turn that ends between two updates (no busy seen) once the reply is there', async () => {
    const { result, update } = await started();
    await speakAndSend('quick one');
    update({ events: [user('u0'), assistant('a0', 'Earlier reply.'), user('u1'), assistant('a1', 'Quick answer.')] });
    expect(result.current.phase).toBe('speaking');
    expect(synth.saying).toBe('Quick answer.');
  });

  it('waits for its own message when the session was busy with an older turn', async () => {
    const { result, update } = await started({ state: 'busy' });
    await speakAndSend('next thing');
    // the older turn ends: its reply is not read, the message is still queued
    update({ state: 'idle', queued: 1, events: [user('u0'), assistant('a0', 'Earlier reply.'), assistant('a9', 'Old turn reply.')] });
    expect(result.current.phase).toBe('working');
    update({ queued: 0 });
    expect(result.current.phase).toBe('working');
    update({ state: 'busy', events: [user('u0'), assistant('a0', 'Earlier reply.'), assistant('a9', 'Old turn reply.'), user('u1')] });
    update({ state: 'idle', events: [user('u0'), assistant('a0', 'Earlier reply.'), assistant('a9', 'Old turn reply.'), user('u1'), assistant('a1', 'New reply.')] });
    expect(synth.saying).toBe('New reply.');
  });

  it('says so when the turn ends without text', async () => {
    const { update } = await started();
    await speakAndSend('run the tests');
    update({ state: 'busy', events: [user('u0'), assistant('a0', 'Earlier reply.'), user('u1')] });
    update({ state: 'idle' });
    expect(synth.saying).toBe('Claude is done, with no text to read. Go ahead.');
  });

  it('interrupt stops reading and listens at once', async () => {
    const { result, update } = await started();
    await speakAndSend('hello');
    update({ state: 'busy', events: [user('u0'), assistant('a0', 'Earlier reply.'), user('u1')] });
    update({ state: 'idle', events: [user('u0'), assistant('a0', 'Earlier reply.'), user('u1'), assistant('a1', 'A long reply.')] });
    expect(result.current.phase).toBe('speaking');
    const cancels = synth.cancels;
    act(() => result.current.interrupt());
    expect(synth.cancels).toBe(cancels + 1);
    expect(result.current.phase).toBe('listening');
    expect(FakeRecognition.last.started).toBe(true);
    await flush();
    expect(result.current.phase).toBe('listening');
  });

  it('end stops listening and reading, silently', async () => {
    const { result } = await started();
    const rec = FakeRecognition.last;
    const said = synth.spoken.length;
    act(() => result.current.end());
    expect(result.current.active).toBe(false);
    expect(rec.aborted).toBe(true);
    expect(result.current.notice).toBeNull();
    expect(synth.spoken.length).toBe(said);
  });

  it('ends with a notice when the session disconnects', async () => {
    const { result, update } = await started();
    update({ state: 'disconnected' });
    expect(result.current.active).toBe(false);
    expect(result.current.notice).toBe('disconnected');
    expect(synth.saying).toBe('The session disconnected. Call ended.');
  });

  it('ends with a notice when a permission prompt needs the screen', async () => {
    const { result, update } = await started();
    await speakAndSend('edit the file');
    update({ state: 'waiting', waitingKind: 'permission' });
    expect(result.current.active).toBe(false);
    expect(result.current.notice).toBe('screen');
  });

  it('leaving the conversation (unmount) stops the speech and the microphone', async () => {
    const { unmount } = await started();
    const rec = FakeRecognition.last;
    const cancels = synth.cancels;
    unmount();
    expect(rec.aborted).toBe(true);
    // nothing new is read once the conversation is gone
    expect(synth.cancels).toBeGreaterThanOrEqual(cancels);
    expect(synth.queue).toEqual([]);
  });

  it('reads a question with its options, takes the spoken answer and goes back to waiting', async () => {
    const { result, update, onAnswer } = await started();
    await speakAndSend('commit it');
    update({ state: 'busy', events: [user('u0'), assistant('a0', 'Earlier reply.'), user('u1')] });
    update({ state: 'waiting', waitingKind: 'question', pendingQuestion: question });
    expect(result.current.asking).toBe(true);
    expect(synth.saying).toBe('Commit now? 2 options. Option 1: Yes, commit. Option 2: Not yet. Say the number or the name of the option.');
    await finishSpeech();
    expect(result.current.phase).toBe('listening');

    // no match: says so and listens again
    await speakAndSend('banana');
    expect(onAnswer).not.toHaveBeenCalled();
    expect(synth.saying).toBe("I didn't catch the option. Say its number or its name.");
    await finishSpeech();

    await speakAndSend('number two');
    expect(onAnswer).toHaveBeenCalledWith('tu1', { 'Commit now?': 'Not yet' });
    expect(synth.saying).toBe('Answered: Not yet.');
    update({ state: 'busy', waitingKind: undefined, pendingQuestion: undefined });
    await finishSpeech();
    expect(result.current.asking).toBe(false);
    expect(result.current.phase).toBe('working');
    update({ state: 'idle', events: [user('u0'), assistant('a0', 'Earlier reply.'), user('u1'), assistant('a1', 'Left it uncommitted.')] });
    expect(synth.saying).toBe('Left it uncommitted.');
  });

  it('a question answered on screen meanwhile is no longer asked', async () => {
    const { result, update } = await started();
    update({ state: 'waiting', waitingKind: 'question', pendingQuestion: question });
    expect(result.current.asking).toBe(true);
    update({ state: 'busy', waitingKind: undefined, pendingQuestion: undefined });
    expect(result.current.asking).toBe(false);
    expect(result.current.phase).toBe('working');
  });

  it('ends politely after repeated silence', async () => {
    const { result } = await started();
    act(() => vi.advanceTimersByTime(NO_SPEECH_MS));
    expect(synth.saying).toBe("I didn't hear anything. Go ahead.");
    await finishSpeech();
    expect(result.current.phase).toBe('listening');
    for (let i = 1; i < MAX_SILENT_LISTENS; i++) {
      // the browser ending on its own without words counts the same
      act(() => FakeRecognition.last.fail('no-speech'));
    }
    expect(result.current.active).toBe(false);
    expect(result.current.notice).toBe('silence');
  });

  it('ends with a notice when the microphone is blocked', async () => {
    const { result } = await started();
    act(() => FakeRecognition.last.fail('not-allowed'));
    expect(result.current.active).toBe(false);
    expect(result.current.notice).toBe('mic.denied');
  });

  it('a message the hub refuses goes back to the box and ends the call', async () => {
    const { result, onSendFailed } = await started({}, { failSend: true });
    await speakAndSend('lost words');
    expect(onSendFailed).toHaveBeenCalledWith('lost words');
    expect(result.current.notice).toBe('sendFailed');
  });

  it('mute stops listening until it is turned back on', async () => {
    const { result } = await started();
    const rec = FakeRecognition.last;
    act(() => result.current.toggleMute());
    expect(result.current.muted).toBe(true);
    expect(rec.aborted).toBe(true);
    act(() => vi.advanceTimersByTime(NO_SPEECH_MS * 3));
    expect(result.current.active).toBe(true);
    act(() => result.current.toggleMute());
    expect(FakeRecognition.last).not.toBe(rec);
    expect(FakeRecognition.last.started).toBe(true);
  });

  it('words heard when the browser ends listening are sent', async () => {
    const { onSend } = await started();
    act(() => FakeRecognition.last.say(['almost', false]));
    act(() => FakeRecognition.last.end());
    await flush();
    expect(onSend).toHaveBeenCalledWith('almost');
  });
});
