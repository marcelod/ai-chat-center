import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeRecognition, installSpeech } from './speechMock';
import { speechLang, speechSupported, useSpeechRecognition } from './useSpeechRecognition';

let undo: (() => void) | undefined;
afterEach(() => {
  undo?.();
  undo = undefined;
});

const mount = (lang = 'en-US') => {
  const onTranscript = vi.fn();
  const view = renderHook(({ l }) => useSpeechRecognition({ lang: l, onTranscript }), { initialProps: { l: lang } });
  return { ...view, onTranscript };
};

describe('speechSupported', () => {
  it('needs the API and a secure context', () => {
    expect(speechSupported()).toBe(false);
    undo = installSpeech({ secure: false });
    expect(speechSupported()).toBe(false);
    undo();
    undo = installSpeech();
    expect(speechSupported()).toBe(true);
  });

  it('maps the app language to a recognition language', () => {
    expect(speechLang('pt-BR')).toBe('pt-BR');
    expect(speechLang('en')).toBe('en-US');
  });
});

describe('useSpeechRecognition', () => {
  it('listens continuously with interim results in the given language', () => {
    undo = installSpeech();
    const { result } = mount('pt-BR');
    expect(result.current.supported).toBe(true);
    act(() => result.current.start());
    const r = FakeRecognition.last;
    expect(r).toMatchObject({ started: true, lang: 'pt-BR', continuous: true, interimResults: true });
    expect(result.current.listening).toBe(true);
  });

  it('joins every segment heard so far and says when all of it is final', () => {
    undo = installSpeech();
    const { result, onTranscript } = mount();
    act(() => result.current.start());
    act(() => FakeRecognition.last.say(['hello', false]));
    expect(onTranscript).toHaveBeenLastCalledWith('hello', false);
    act(() => FakeRecognition.last.say(['hello there', true], [' how are', false]));
    expect(onTranscript).toHaveBeenLastCalledWith('hello there how are', false);
    act(() => FakeRecognition.last.say(['hello there', true], [' how are you', true]));
    expect(onTranscript).toHaveBeenLastCalledWith('hello there how are you', true);
  });

  it('stop lets the last words in, then ends', () => {
    undo = installSpeech();
    const { result, onTranscript } = mount();
    act(() => result.current.start());
    const r = FakeRecognition.last;
    act(() => result.current.stop());
    expect(r.stopped).toBe(true);
    expect(result.current.listening).toBe(false);
    act(() => r.say(['last words', true]));
    expect(onTranscript).toHaveBeenLastCalledWith('last words', true);
    act(() => r.end());
    act(() => result.current.start());
    expect(FakeRecognition.instances).toHaveLength(2);
  });

  it('cancel drops what was still coming', () => {
    undo = installSpeech();
    const { result, onTranscript } = mount();
    act(() => result.current.start());
    const r = FakeRecognition.last;
    act(() => result.current.cancel());
    expect(r.aborted).toBe(true);
    expect(result.current.listening).toBe(false);
    act(() => r.say(['too late', true]));
    expect(onTranscript).not.toHaveBeenCalled();
  });

  it.each([
    ['not-allowed', 'denied'],
    ['service-not-allowed', 'denied'],
    ['no-speech', 'noSpeech'],
    ['audio-capture', 'noMic'],
    ['network', 'network'],
    ['language-not-supported', 'failed'],
  ])('turns the %s error into %s and stops listening', (code, kind) => {
    undo = installSpeech();
    const { result } = mount();
    act(() => result.current.start());
    act(() => FakeRecognition.last.fail(code));
    expect(result.current.error).toBe(kind);
    expect(result.current.listening).toBe(false);
    act(() => result.current.start());
    expect(result.current.error).toBeNull();
  });

  it('a failing start is an error, not a crash', () => {
    undo = installSpeech();
    const { result } = mount();
    vi.spyOn(FakeRecognition.prototype, 'start').mockImplementationOnce(() => {
      throw new Error('InvalidStateError');
    });
    act(() => result.current.start());
    expect(result.current.listening).toBe(false);
    expect(result.current.error).toBe('failed');
  });

  it('turns the microphone off when unmounted', () => {
    undo = installSpeech();
    const { result, unmount } = mount();
    act(() => result.current.start());
    unmount();
    expect(FakeRecognition.last.aborted).toBe(true);
  });
  it('onEnd says how recognition ended, never after cancel', () => {
    undo = installSpeech();
    const onEnd = vi.fn();
    const { result } = renderHook(() => useSpeechRecognition({ lang: 'en-US', onTranscript: () => {}, onEnd }));
    act(() => result.current.start());
    act(() => FakeRecognition.last.end());
    expect(onEnd).toHaveBeenLastCalledWith(null);
    act(() => result.current.start());
    act(() => FakeRecognition.last.fail('network'));
    expect(onEnd).toHaveBeenLastCalledWith('network');
    act(() => result.current.start());
    const r = FakeRecognition.last;
    act(() => result.current.cancel());
    act(() => r.end());
    expect(onEnd).toHaveBeenCalledTimes(2);
  });
});
