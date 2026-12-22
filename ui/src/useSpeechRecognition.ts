import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Speech to text with the browser's Web Speech API (backlog "Entrada por voz", step 1: dictation). Kept apart
 * from the composer so the call mode (step 2: continuous spoken conversation) can reuse it.
 *
 * In Chrome the audio goes to Google's servers for recognition (stated in the READMEs' privacy section).
 */

/** What went wrong, as the UI words it. `aborted` (our own cancel) is not an error. */
export type SpeechError = 'denied' | 'noSpeech' | 'noMic' | 'network' | 'failed';

type Alternative = { transcript: string };
type Result = { readonly isFinal: boolean; readonly length: number; [i: number]: Alternative };
type ResultEvent = { readonly results: { readonly length: number; [i: number]: Result } };
type ErrorEvent = { readonly error: string };
export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: ResultEvent) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

const recognitionCtor = (): RecognitionCtor | undefined => {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** The browser can recognise speech here: the API exists and the page is a secure context (the mic needs one). */
export const speechSupported = (): boolean => Boolean(typeof window !== 'undefined' && window.isSecureContext && recognitionCtor());

/** The recognition language for an app language. */
export const speechLang = (lang: string): string => (lang === 'pt-BR' ? 'pt-BR' : 'en-US');

const errorKind = (code: string): SpeechError | null => {
  switch (code) {
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return 'denied';
    case 'no-speech':
      return 'noSpeech';
    case 'audio-capture':
      return 'noMic';
    case 'network':
      return 'network';
    default:
      return 'failed';
  }
};

const detach = (r: Recognition) => {
  r.onresult = null;
  r.onerror = null;
  r.onend = null;
};

type Options = {
  /** BCP 47 tag, read when listening starts (`speechLang`). */
  lang: string;
  /**
   * Everything heard since `start`, the segments joined by one space. `final`: no part of it may still change.
   * Called again after `stop` while the last words come in, never after `cancel`.
   */
  onTranscript: (text: string, final: boolean) => void;
  /**
   * Recognition ended by itself or after `stop` (never after `cancel`): `error` is what went wrong, null when it
   * just ended (call mode listens again or sends what it heard).
   */
  onEnd?: (error: SpeechError | null) => void;
};

export function useSpeechRecognition({ lang, onTranscript, onEnd }: Options) {
  const [supported] = useState(speechSupported);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<SpeechError | null>(null);
  const rec = useRef<Recognition | null>(null);
  const callback = useRef(onTranscript);
  callback.current = onTranscript;
  const ended = useRef(onEnd);
  ended.current = onEnd;

  /** Stops at once and drops whatever was still being recognised. */
  const cancel = useCallback(() => {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    detach(r);
    try {
      r.abort();
    } catch {
      // already ended
    }
    setListening(false);
  }, []);

  /** Stops listening; the words already spoken still arrive (onTranscript), then it ends. */
  const stop = useCallback(() => {
    const r = rec.current;
    if (!r) return;
    setListening(false);
    try {
      r.stop();
    } catch {
      cancel();
    }
  }, [cancel]);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || rec.current) return;
    let r: Recognition;
    try {
      r = new Ctor();
    } catch {
      setError('failed');
      return;
    }
    r.lang = lang;
    r.continuous = true; // keeps listening through pauses: the person stops it, never the silence
    r.interimResults = true; // words show up while they are spoken
    r.maxAlternatives = 1;
    let failure: SpeechError | null = null;
    r.onresult = (e) => {
      if (rec.current !== r) return;
      const parts: string[] = [];
      let final = true;
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        const said = res?.[0]?.transcript.trim();
        if (said) parts.push(said);
        if (!res?.isFinal) final = false;
      }
      callback.current(parts.join(' '), final);
    };
    r.onerror = (e) => {
      if (rec.current !== r) return;
      const kind = errorKind(e.error);
      if (kind) {
        failure = kind;
        setError(kind);
      }
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      detach(r);
      setListening(false);
      ended.current?.(failure);
    };
    setError(null);
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      rec.current = null;
      detach(r);
      setError('failed');
    }
  }, [lang]);

  const clearError = useCallback(() => setError(null), []);

  // Leaving (another conversation, the app closing) turns the microphone off.
  useEffect(() => cancel, [cancel]);

  return { supported, listening, error, start, stop, cancel, clearError };
}
