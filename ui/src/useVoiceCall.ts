import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatEvent, PendingQuestion, SessionView } from '@shared/types';
import { useLang, useT } from './i18n';
import { speechLang, speechSupported, useSpeechRecognition, type SpeechError } from './useSpeechRecognition';
import { speak, ttsSupported, warmVoices, type Speech } from './speechSynthesis';
import { matchOptions, speakableQuestion, speakableReply } from './voiceText';

/**
 * Call mode (backlog "Entrada por voz", step 2; spec 2026-12-22-voice-call-mode): a spoken conversation with the
 * session. Listen → after a pause, send what was heard as a normal message → wait for the turn to end → read the
 * reply aloud → listen again. The microphone is off while Claude works and while the reply is read (the speaker
 * would be heard), so interrupting is a tap, never the voice.
 */

/** A pause this long after the last final words sends them. */
export const SEND_PAUSE_MS = 1500;
/** Words still marked interim that stop changing for this long are sent too (the browser may never finalise them). */
export const INTERIM_PAUSE_MS = 3500;
/** Listening this long without a word counts as one silent listen. */
export const NO_SPEECH_MS = 12000;
/** Silent listens in a row that end the call. */
export const MAX_SILENT_LISTENS = 2;
/** Spoken answers that match no option before the question goes back to the screen. */
export const MAX_ANSWER_MISSES = 3;

export type CallPhase = 'listening' | 'sending' | 'working' | 'speaking';
/** Why the call ended by itself: the on-screen notice and the sentence said (`ui.call.ended.*`). */
export type CallEnd = 'disconnected' | 'screen' | 'silence' | 'sendFailed' | 'questionScreen' | `mic.${SpeechError}`;

/** What the call needs to know about the session, read on every change. */
export type CallSession = {
  state: SessionView['state'];
  waitingKind?: SessionView['waitingKind'];
  pendingQuestion?: PendingQuestion;
  /** App messages still queued for the session. */
  queued: number;
  events: readonly ChatEvent[];
};

type Options = {
  session: CallSession;
  onSend: (text: string) => Promise<void>;
  /** Answers the pending question (the app may answer questions); without it a question ends the call. */
  onAnswer?: (toolUseId: string, answers: Record<string, string>) => Promise<void>;
  /** A spoken message the hub refused: the composer keeps it in the box. */
  onSendFailed?: (text: string) => void;
};

type Turn = { baseline: string | null; sentAt: number; busyAtSend: boolean; sawBusy: boolean };
type Asking = { toolUseId: string; questions: PendingQuestion['questions']; index: number; answers: Record<string, string>; misses: number };

/** The browser can both recognise speech and read aloud. */
export const callSupported = () => speechSupported() && ttsSupported();

export function useVoiceCall({ session, onSend, onAnswer, onSendFailed }: Options) {
  const t = useT();
  const lang = useLang();
  const tag = speechLang(lang);
  const [supported] = useState(callSupported);
  const [active, setActive] = useState(false);
  const [phase, setPhaseState] = useState<CallPhase>('listening');
  const [heard, setHeard] = useState('');
  const [muted, setMutedState] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [notice, setNotice] = useState<CallEnd | null>(null);
  const [asking, setAsking] = useState(false);

  const activeRef = useRef(false);
  const phaseRef = useRef<CallPhase>('listening');
  const mutedRef = useRef(false);
  const heardRef = useRef('');
  const tts = useRef<Speech | null>(null);
  /** What comes after the sentence being read: interrupting jumps to it. */
  const next = useRef<(() => void) | null>(null);
  const pause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const silence = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const silent = useRef(0);
  const turn = useRef<Turn | null>(null);
  const ask = useRef<Asking | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const props = useRef({ onSend, onAnswer, onSendFailed, t, tag });
  props.current = { onSend, onAnswer, onSendFailed, t, tag };

  const setPhase = (p: CallPhase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const setHeardText = (s: string) => {
    heardRef.current = s;
    setHeard(s);
  };
  const clearTimers = () => {
    clearTimeout(pause.current);
    clearTimeout(silence.current);
  };
  const stopSpeaking = () => {
    const s = tts.current;
    tts.current = null;
    next.current = null;
    s?.cancel();
  };

  // The loop's steps call each other through this ref: each one reads the latest state, never a stale closure.
  const loop = useRef({
    listen: () => {},
    commit: () => {},
    say: (_text: string, _then: () => void) => {},
    evaluate: () => {},
    finish: (_reason: CallEnd | null) => {},
  });

  const rec = useSpeechRecognition({
    lang: tag,
    onTranscript: (text, final) => {
      if (!activeRef.current || phaseRef.current !== 'listening') return;
      setHeardText(text);
      clearTimers();
      if (text.trim()) pause.current = setTimeout(() => loop.current.commit(), final ? SEND_PAUSE_MS : INTERIM_PAUSE_MS);
    },
    onEnd: (error) => {
      if (!activeRef.current || phaseRef.current !== 'listening' || mutedRef.current) return;
      clearTimers();
      if (error && error !== 'noSpeech') return loop.current.finish(`mic.${error}`);
      if (heardRef.current.trim()) return loop.current.commit();
      silentListen();
    },
  });
  const recRef = useRef(rec);
  recRef.current = rec;

  const silentListen = () => {
    recRef.current.cancel();
    clearTimers();
    silent.current += 1;
    if (silent.current >= MAX_SILENT_LISTENS) return loop.current.finish('silence');
    loop.current.say(props.current.t('ui.call.say.silence'), () => loop.current.listen());
  };

  loop.current.listen = () => {
    if (!activeRef.current) return;
    clearTimers();
    setHeardText('');
    setPhase('listening');
    if (mutedRef.current) return;
    recRef.current.start();
    silence.current = setTimeout(silentListen, NO_SPEECH_MS);
  };

  loop.current.say = (text, then) => {
    recRef.current.cancel();
    clearTimers();
    stopSpeaking();
    setPhase('speaking');
    const s = speak(text, props.current.tag);
    tts.current = s;
    next.current = then;
    void s.done.then(() => {
      if (tts.current !== s || !activeRef.current) return;
      tts.current = null;
      next.current = null;
      then();
    });
  };

  const askCurrent = () => {
    const a = ask.current;
    if (!a) return;
    const q = a.questions[a.index];
    const { t: tr } = props.current;
    const text = speakableQuestion(q, {
      options: (n) => tr('ui.call.question.options', { n }),
      option: (n, label) => tr('ui.call.question.option', { n, label }),
      howTo: (multi) => tr(multi ? 'ui.call.question.howToMulti' : 'ui.call.question.howTo'),
    });
    loop.current.say(text, () => loop.current.listen());
  };

  const startQuestion = (pq: PendingQuestion) => {
    if (!props.current.onAnswer) return loop.current.finish('questionScreen');
    ask.current = { toolUseId: pq.toolUseId, questions: pq.questions, index: 0, answers: {}, misses: 0 };
    setAsking(true);
    askCurrent();
  };

  const answer = async (spoken: string) => {
    const a = ask.current;
    if (!a) return;
    const q = a.questions[a.index];
    const picked = matchOptions(spoken, q);
    const { t: tr } = props.current;
    if (!picked) {
      a.misses += 1;
      if (a.misses >= MAX_ANSWER_MISSES) return loop.current.finish('questionScreen');
      return loop.current.say(tr('ui.call.question.noMatch'), () => loop.current.listen());
    }
    a.answers[q.question] = picked.join(', ');
    a.misses = 0;
    if (a.index + 1 < a.questions.length) {
      a.index += 1;
      return askCurrent();
    }
    setPhase('sending');
    try {
      await props.current.onAnswer?.(a.toolUseId, a.answers);
    } catch {
      if (ask.current === a) loop.current.finish('questionScreen');
      return;
    }
    if (ask.current !== a || !activeRef.current) return;
    ask.current = null;
    setAsking(false);
    loop.current.say(tr('ui.call.question.answered', { answer: Object.values(a.answers).join('; ') }), () => {
      setPhase('working');
      loop.current.evaluate();
    });
  };

  loop.current.commit = () => {
    if (!activeRef.current || phaseRef.current !== 'listening') return;
    const text = heardRef.current.trim();
    clearTimers();
    recRef.current.cancel();
    if (!text) return loop.current.listen();
    silent.current = 0;
    if (ask.current) return void answer(text);
    const s = sessionRef.current;
    turn.current = { baseline: s.events.at(-1)?.id ?? null, sentAt: Date.now(), busyAtSend: s.state === 'busy', sawBusy: false };
    setPhase('sending');
    void props.current.onSend(text).then(
      () => {
        if (!activeRef.current) return;
        setHeardText('');
        setPhase('working');
        loop.current.evaluate();
      },
      () => {
        props.current.onSendFailed?.(text);
        loop.current.finish('sendFailed');
      },
    );
  };

  /** Reacts to the session: a question, something that needs the screen, the end of the turn. */
  loop.current.evaluate = () => {
    if (!activeRef.current) return;
    const s = sessionRef.current;
    if (s.state === 'disconnected') return loop.current.finish('disconnected');
    const p = phaseRef.current;
    // A question answered on screen meanwhile: stop asking it.
    if (ask.current && s.pendingQuestion?.toolUseId !== ask.current.toolUseId) {
      ask.current = null;
      setAsking(false);
      stopSpeaking();
      recRef.current.cancel();
      clearTimers();
      setHeardText('');
      setPhase('working');
    }
    if (p === 'sending' || p === 'speaking') return;
    if (s.pendingQuestion && !ask.current) return startQuestion(s.pendingQuestion);
    if (s.state === 'waiting' && !s.pendingQuestion) return loop.current.finish('screen');
    const tr = turn.current;
    if (phaseRef.current !== 'working' || !tr) return;
    const evs = s.events;
    const base = tr.baseline === null ? -1 : evs.findIndex((e) => e.id === tr.baseline);
    const after = base >= 0 || tr.baseline === null ? evs.slice(base + 1) : evs.filter((e) => Date.parse(e.ts) >= tr.sentAt - 2000);
    const userAt = after.findIndex((e) => e.kind === 'user');
    const delivered = userAt >= 0 || (!tr.busyAtSend && s.queued === 0);
    if (delivered && s.state === 'busy') tr.sawBusy = true;
    if (s.state !== 'idle' || s.queued > 0) return;
    const reply = userAt >= 0 ? after.slice(userAt + 1).filter((e): e is Extract<ChatEvent, { kind: 'assistant' }> => e.kind === 'assistant').at(-1) : undefined;
    if (!tr.sawBusy && !reply) return;
    turn.current = null;
    const { t: tx } = props.current;
    const text = reply
      ? speakableReply(reply.text, {
          code: tx('ui.call.read.code'),
          table: tx('ui.call.read.table'),
          image: tx('ui.call.read.image'),
          link: tx('ui.call.read.link'),
          more: tx('ui.call.read.more'),
        })
      : '';
    loop.current.say(text || tx('ui.call.say.noText'), () => loop.current.listen());
  };

  /** Ends the call. `reason`: it ended by itself; its notice is shown and said. Null: the person ended it. */
  loop.current.finish = (reason) => {
    if (!activeRef.current) return;
    activeRef.current = false;
    clearTimers();
    recRef.current.cancel();
    stopSpeaking();
    turn.current = null;
    ask.current = null;
    setAsking(false);
    setActive(false);
    setHeardText('');
    setNotice(reason);
    if (reason) speak(props.current.t(`ui.call.ended.${reason}`), props.current.tag);
  };

  const start = useCallback(() => {
    if (activeRef.current || !callSupported()) return;
    warmVoices();
    activeRef.current = true;
    mutedRef.current = false;
    setMutedState(false);
    silent.current = 0;
    turn.current = null;
    ask.current = null;
    setNotice(null);
    setStartedAt(Date.now());
    setActive(true);
    const s = sessionRef.current;
    if (s.pendingQuestion) return loop.current.evaluate();
    loop.current.say(props.current.t('ui.call.say.hello'), () => loop.current.listen());
  }, []);

  const end = useCallback(() => loop.current.finish(null), []);

  /** Stops reading aloud and goes on at once: listening, or back to waiting when a question was just answered. */
  const interrupt = useCallback(() => {
    if (!activeRef.current || phaseRef.current !== 'speaking') return;
    const then = next.current;
    stopSpeaking();
    then?.();
  }, []);

  /** Mutes or unmutes the microphone. While muted the call waits; unmuting listens again. */
  const toggleMute = useCallback(() => {
    if (!activeRef.current) return;
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMutedState(next);
    if (phaseRef.current !== 'listening') return;
    if (next) {
      clearTimers();
      recRef.current.cancel();
      setHeardText('');
    } else {
      silent.current = 0;
      loop.current.listen();
    }
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  // Every session change may move the loop on (the turn ended, a question, a disconnect).
  useEffect(() => {
    loop.current.evaluate();
  }, [session.state, session.waitingKind, session.pendingQuestion, session.queued, session.events]);

  // Leaving the conversation ends the call; nothing is said (another conversation is on screen).
  useEffect(
    () => () => {
      activeRef.current = false;
      clearTimeout(pause.current);
      clearTimeout(silence.current);
      const s = tts.current;
      tts.current = null;
      s?.cancel();
    },
    [],
  );

  return { supported, active, phase, heard, muted, startedAt, notice, asking, start, end, interrupt, toggleMute, clearNotice };
}

export type VoiceCall = ReturnType<typeof useVoiceCall>;
