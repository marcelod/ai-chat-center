import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, withAttachments } from '@shared/attachments';
import { MAX_MESSAGE_TEXT } from '@shared/limits';
import { useLang, useT } from '../i18n';
import { joinText, loadDraft, saveDraft } from '../drafts';
import { sideQuestionOf } from '@shared/sideQuestions';
import { sideRefusalKey } from '../useSideQuestions';
import { InfoIcon, MicIcon, PaperclipIcon, SendIcon, WaveIcon } from './icons';
import { PendingAttachments, type PendingFile } from './Attachments';
import { classify, suggestions } from '../commands';
import { QuickReplies } from './QuickReplies';
import { useMessageHistory } from '../useMessageHistory';
import { speechLang, useSpeechRecognition } from '../useSpeechRecognition';
import { useVoiceCall, type CallSession } from '../useVoiceCall';
import { CallBar } from './CallBar';

type Props = {
  sessionId: string;
  name: string;
  disabled: boolean;
  /** Shown under the box while `disabled`, instead of the "type /cc in its terminal" hint. */
  disabledHint?: string;
  blockedByQuestion?: boolean;
  /** `now` (spec 2026-12-02-send-now): sent with Ctrl+Enter (⌘+Enter), delivered into the running turn. */
  onSend: (text: string, opts?: { now?: boolean }) => Promise<void>;
  /** Uploads one file to the hub and resolves to its absolute path. Without it, nothing can be attached. */
  onUpload?: (file: File) => Promise<string>;
  /**
   * Types a slash command into a background session (spec 2026-11-24-background-sessions). Present only for
   * a background session: there, a one-line message starting with `/` goes here instead of onSend.
   */
  onCommand?: (text: string) => Promise<void>;
  /**
   * Asks a side question: a typed `/btw …` goes here in every kind of session, also while Claude works. Rejects
   * with the reason, and the text comes back to the box. `''`: `/btw` alone, which opens the list.
   */
  onSide?: (question: string) => Promise<void>;
  /** Text to add to the box, after what is there and never sent; `onInserted` once it is there. */
  insert?: string | null;
  onInserted?: () => void;
  /** Claude Code rejected the last command as unknown: the conversation says so, and "sent" goes away. */
  commandRejected?: boolean;
  /** Short id of the background session, for "use claude attach <id>" when a command needs the terminal. */
  attachId?: string;
  /**
   * The app can show this session's screen (spec 2026-11-27-session-screen-terminal): commands that only draw
   * there (/status, /context…) are sent too, and this is called with the command once the hub typed it.
   */
  onScreenCommand?: (cmd: string) => void;
  /**
   * The app cannot type commands into this session: a typed command name gets a line saying why. `true`: an
   * interactive (terminal) session; a string: the translation key of another reason (a hub on Windows).
   */
  terminalHint?: boolean | string;
  /** Shown right of the keyboard hint (ChatView: model and effort, mode, plugin version). */
  controls?: React.ReactNode;
  /** Shown left of Send (ChatView: "Open in a terminal" for a background session). */
  beforeSend?: React.ReactNode;
  /**
   * A queued message being edited (spec 2026-12-01-queue-edit): its text replaces the box (what was typed comes
   * back after), Send goes to onEditSend, Esc or Cancel edit to onEditCancel. `note`: shown under the banner;
   * `allowEmpty`: the message keeps attachments, so an empty text can still be sent.
   */
  edit?: { key: string; text: string; note?: string; allowEmpty?: boolean } | null;
  /** Rejects when the hub refused: the text stays in the box. */
  onEditSend?: (text: string, opts?: { now?: boolean }) => Promise<void>;
  onEditCancel?: () => void;
  /** What the author sent in this conversation, oldest first (sentHistory): ↑ and ↓ walk it. */
  history?: readonly string[];
  /**
   * Claude Code's next-message suggestion (spec 2026-12-02-next-message-suggestion): shown as grey text in
   * the empty field; Tab, → or a tap on it fills the field (never sends). Untrusted text, shown as text only.
   */
  suggestion?: string;
  /** A line above the box that does not stop sending (ChatView: the cold prompt cache warning). `title`: its tooltip. */
  notice?: { text: string; title?: string };
  /**
   * What call mode needs (spec 2026-12-22-voice-call-mode): the session's state, queue and events, and how to answer
   * its pending question by voice. Without it there is no call button.
   */
  voice?: { session: CallSession; onAnswer?: (toolUseId: string, answers: Record<string, string>) => Promise<void> };
};
/** A one-line message that names a slash command (`/compact`, `/rename x`): the hub's rule (bgSessions.isValidCommand). A path such as `/home/x` is text. */
export const isSlashCommand = (text: string) => text.length <= 200 && /^\/[A-Za-z0-9][\w:.-]*( [^\n]*)?$/.test(text);
type CommandNote = { kind: 'sent' | 'sentScreen' | 'busy' | 'terminalOpen' | 'windows' | 'failed' | 'screen' | 'terminal'; cmd: string };
type Failure = { kind: 'disconnected' } | { kind: 'version'; direction: 'older' | 'newer' } | { kind: 'failed'; text: string };
type AttachError = { kind: 'tooLarge'; name: string } | { kind: 'tooMany' } | { kind: 'upload' };

let nextFileId = 0;
const objectUrl = (f: File): string | undefined => {
  if (!f.type.startsWith('image/') || typeof URL.createObjectURL !== 'function') return undefined;
  try {
    return URL.createObjectURL(f);
  } catch {
    return undefined;
  }
};
const revoke = (p: PendingFile) => {
  if (p.url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(p.url);
};
const hasFiles = (dt: DataTransfer | null) => Boolean(dt && Array.from(dt.types ?? []).includes('Files'));

/** The session runs another version of the plugin (audit R5-M1): `session-older-version` / `session-newer-version`. */
const versionOf = (e: unknown): 'older' | 'newer' | null => {
  const c = (e as { code?: unknown } | null)?.code;
  return c === 'session-older-version' ? 'older' : c === 'session-newer-version' ? 'newer' : null;
};

const statusOf = (e: unknown): number | undefined => {
  const s = (e as { status?: unknown } | null)?.status;
  return typeof s === 'number' ? s : Number((e as Error | null)?.message);
};

const codeOf = (e: unknown): unknown => (e as { code?: unknown } | null)?.code;

/** What was typed before dictation started, then what is being said, one space between them. */
const withSpoken = (base: string, said: string) => (!base ? said : !said ? base : `${base} ${said}`);

const NO_HISTORY: readonly string[] = [];
const NO_CALL: CallSession = { state: 'idle', queued: 0, events: [] };

export const LINE_PX = 22;
export const PAD_PX = 12;
export const MAX_LINES = 8;
export const MAX_HEIGHT = MAX_LINES * LINE_PX + 2 * PAD_PX;

export function Composer({ sessionId, name, disabled: sessionOff, disabledHint, blockedByQuestion = false, onSend, onUpload, onCommand, onSide, insert = null, onInserted, commandRejected = false, onScreenCommand, attachId, terminalHint = false, controls, beforeSend, edit = null, onEditSend, onEditCancel, history = NO_HISTORY, suggestion, notice, voice }: Props) {
  const t = useT();
  const lang = useLang();
  const disabled = sessionOff || blockedByQuestion;
  const [text, setText] = useState(() => loadDraft(sessionId));
  const [failure, setFailure] = useState<Failure | null>(null);
  const [tooLong, setTooLong] = useState(false);
  // Attachments live in memory only (not in the draft): they need not survive a reload.
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [attachError, setAttachError] = useState<AttachError | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [command, setCommand] = useState<CommandNote | null>(null);
  /** Why the last side question was not asked (an i18n key). */
  const [sideError, setSideError] = useState<string | null>(null);
  /** A slash command typed in an interactive session: held until the user says to send it as text. */
  const [asText, setAsText] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  // The list of commands shown while a command name is typed in a background session (spec 2026-11-25-app-batch).
  const [pick, setPick] = useState(0);
  const [menuOff, setMenuOff] = useState<string | null>(null);
  const menu = onCommand && !disabled && menuOff !== text ? suggestions(text, { screen: Boolean(onScreenCommand) }) : [];
  const menuList = useRef<HTMLUListElement>(null);
  const menuOpen = menu.length > 0;
  const active = menuOpen ? Math.min(pick, menu.length - 1) : -1;
  // The list opens on its first item every time (it is unmounted while closed, so its scroll starts at the top).
  useLayoutEffect(() => {
    if (menuOpen) setPick(0);
  }, [menuOpen]);
  // The list is shorter than the catalog (max-h-72): keep the active item in view, for the arrows and for filtering.
  const menuKey = menu.map((c) => c.cmd).join(' ');
  useEffect(() => {
    if (active >= 0) menuList.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active, menuKey]);
  const showTerminalHint = Boolean(terminalHint) && !onCommand && !disabled && asText === null && suggestions(text).length > 0;
  const menuId = `${sessionId}-commands`;
  // Dictation (backlog "Entrada por voz", step 1): what is said shows up in the box while it is spoken, after
  // what was already typed. The box is read-only while listening; Send (or Enter) stops and sends at once, the
  // microphone button stops and leaves the text to edit. Silence never sends.
  const speechBase = useRef('');
  /** The text dictation last put in the box: a late result after stop is dropped once the box changed. */
  const spoken = useRef<string | null>(null);
  const speech = useSpeechRecognition({
    lang: speechLang(lang),
    onTranscript: (said) => {
      if (spoken.current !== null && textRef.current !== spoken.current) return;
      const next = withSpoken(speechBase.current, said);
      spoken.current = next;
      textRef.current = next;
      setText(next);
    },
  });
  const listening = speech.listening;
  // Call mode (step 2): a spoken conversation; the call bar takes the place of the box while it lasts. Dictation
  // and the call never run together.
  const call = useVoiceCall({
    session: voice?.session ?? NO_CALL,
    onSend: (body) => onSend(body),
    onAnswer: voice?.onAnswer,
    onSendFailed: (body) => setText((cur) => joinText(cur, body)),
  });
  const inCall = call.active;
  // The suggestion as grey text in the empty field (spec 2026-12-02-next-message-suggestion). Esc puts it
  // away until Claude Code proposes another one.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const ghost =
    suggestion && suggestion !== dismissed && text === '' && !edit && !disabled && !uploading && !listening && !inCall && files.length === 0 && asText === null ? suggestion : null;
  const ghostId = `${sessionId}-suggestion`;
  const picker = useRef<HTMLInputElement>(null);
  const filesRef = useRef(files);
  filesRef.current = files;
  // Hub path of each pending file already uploaded (by PendingFile id): a retry after a partial failure reuses it.
  const uploadedRef = useRef(new Map<string, string>());
  // Thumbnails are object URLs: released when the composer goes away.
  useEffect(() => () => filesRef.current.forEach(revoke), []);

  const addFiles = (list: File[]) => {
    if (!onUpload || disabled || uploading || edit || list.length === 0) return;
    let error: AttachError | null = null;
    const room = MAX_ATTACHMENTS - filesRef.current.length;
    const fit: File[] = [];
    for (const f of list) {
      if (f.size > MAX_ATTACHMENT_BYTES) error = { kind: 'tooLarge', name: f.name };
      else if (fit.length >= room) error ??= { kind: 'tooMany' };
      else fit.push(f);
    }
    setAttachError(error);
    if (fit.length === 0) return;
    const added = fit.map((file) => ({ id: `f${++nextFileId}`, file, url: objectUrl(file) }));
    const next = [...filesRef.current, ...added];
    filesRef.current = next;
    setFiles(next);
  };
  const removeFile = (id: string) => {
    const gone = filesRef.current.find((f) => f.id === id);
    if (gone) revoke(gone);
    uploadedRef.current.delete(id);
    const next = filesRef.current.filter((f) => f.id !== id);
    filesRef.current = next;
    setFiles(next);
    setAttachError(null);
  };

  // Grow with the content up to 8 lines, then scroll; shrinks back when the text is cleared.
  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    // scrollHeight includes padding but not the border (box-sizing: border-box).
    const border = el.offsetHeight - el.clientHeight;
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT) + border}px`;
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden';
  }, []);
  useLayoutEffect(resize, [text, resize]);
  const recall = useMessageHistory({ entries: history, text, setText, ref, resetKey: sessionId, lineHeight: LINE_PX, padding: PAD_PX });
  // While a sent message is shown (↑), the draft kept for the conversation is the text typed before it.
  // The text of a message in edit is not a draft.
  useEffect(() => {
    if (!edit) saveDraft(sessionId, recall.draftFor(text));
  }, [sessionId, text, edit, recall.draftFor]);

  // A width change (window resize, sidebar toggle) re-wraps the text: measure again.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => resize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [resize]);

  // A failed send keeps its text (drafts spec): put back in the box (409), or held by the retry banner.
  // Either is gone once the chat is switched, so the text then becomes the chat's draft unless it has one.
  const mounted = useRef(false);
  const textRef = useRef(text);
  textRef.current = text;
  // The edit of a queued message takes the box; what was typed in it comes back once the edit ends.
  const stash = useRef<string | null>(null);
  const editKey = edit?.key ?? null;
  const editText = edit?.text ?? '';
  useEffect(() => {
    if (editKey !== null) {
      if (stash.current === null) stash.current = textRef.current;
      setText(editText);
      ref.current?.focus();
    } else if (stash.current !== null) {
      setText(stash.current);
      stash.current = null;
    }
    // Only a new edit (or its end) resets the box, not every render.
  }, [editKey]);
  useEffect(() => {
    if (!insert) return;
    // While a queued message is in edit, what was typed before it is kept aside: the text joins that.
    if (stash.current !== null) stash.current = joinText(stash.current, insert);
    else setText((cur) => joinText(cur.trimEnd(), insert));
    ref.current?.focus();
    onInserted?.();
    // Only a new text is added, not every render.
  }, [insert]);
  const startDictation = () => {
    speechBase.current = textRef.current.replace(/\s+$/, '');
    spoken.current = null;
    setAsText(null);
    speech.start();
  };
  const stopDictation = () => {
    speech.stop();
    const el = ref.current;
    el?.focus();
    setTimeout(() => el?.setSelectionRange(el.value.length, el.value.length), 0);
  };
  // The microphone goes off when the box is taken away from dictation: no session, a question, an upload, an edit.
  const { cancel: cancelDictation } = speech;
  useEffect(() => {
    if (disabled || uploading) cancelDictation();
  }, [disabled, uploading, cancelDictation]);
  useEffect(() => cancelDictation, [editKey, cancelDictation]);
  const startCall = () => {
    speech.cancel();
    setAsText(null);
    call.start();
  };
  // A queued message opened for editing takes the box back: the call ends.
  const { end: endCall } = call;
  useEffect(() => {
    if (editKey !== null) endCall();
  }, [editKey, endCall]);
  // Esc ends the call from anywhere on the page (a dialog that handles its own Esc first is left alone).
  useEffect(() => {
    if (!inCall) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if ((e.target as Element | null)?.closest?.('[role="dialog"]')) return;
      e.preventDefault();
      endCall();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [inCall, endCall]);

  const failureRef = useRef(failure);
  failureRef.current = failure;
  const keepAsDraft = useCallback(
    (body: string) => {
      if (!loadDraft(sessionId)) saveDraft(sessionId, body);
    },
    [sessionId],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const f = failureRef.current;
      if (f?.kind === 'failed' && !textRef.current) keepAsDraft(f.text);
    };
  }, [keepAsDraft]);

  /**
   * Clears the send failure before a new send. A failed text lives only in its retry banner, so it goes back
   * into the box first (review 0.6.11: the next message used to drop it). `keepFailed` leaves the banner up
   * instead (a command or an upload that may still fail and needs the box for its own text).
   */
  const clearFailure = (keepFailed = false) => {
    const f = failureRef.current;
    if (f?.kind !== 'failed') return setFailure(null);
    if (keepFailed) return;
    failureRef.current = null;
    setFailure(null);
    setText((cur) => joinText(f.text, cur));
  };

  const deliver = async (body: string, retry = false, now = false) => {
    if (retry) {
      failureRef.current = null;
      setFailure(null);
    } else clearFailure();
    try {
      await (now ? onSend(body, { now: true }) : onSend(body));
    } catch (e) {
      if (!mounted.current) {
        keepAsDraft(body);
        return;
      }
      if (statusOf(e) === 409) {
        setText((cur) => (cur === body ? cur : joinText(cur, body)));
        const direction = versionOf(e);
        setFailure(direction ? { kind: 'version', direction } : { kind: 'disconnected' });
      } else {
        setFailure({ kind: 'failed', text: body });
      }
    }
  };

  const runCommand = async (cmd: string) => {
    if (!onCommand) return;
    clearFailure(true);
    setCommand(null);
    try {
      await onCommand(cmd);
      const screenCmd = onScreenCommand && classify(cmd) === 'screen' ? cmd.split(' ')[0] : null;
      if (!mounted.current) return; // another conversation is open now: its panel is not this session's
      if (screenCmd) onScreenCommand?.(screenCmd);
      setCommand(screenCmd ? { kind: 'sentScreen', cmd: screenCmd } : { kind: 'sent', cmd });
    } catch (e) {
      if (!mounted.current) return keepAsDraft(cmd);
      const st = statusOf(e);
      setText((cur) => (cur === '' ? cmd : cur));
      // 409 terminal-open: the session is open in terminal mode, where the command would mix with what is typed.
      const busy = codeOf(e) === 'terminal-open' ? 'terminalOpen' : 'busy';
      setCommand({ kind: st === 409 ? busy : st === 501 ? 'windows' : st === 403 ? 'terminal' : 'failed', cmd });
    }
  };

  const runSide = async (typed: string, question: string) => {
    try {
      await onSide?.(question);
    } catch (e) {
      if (!mounted.current) return keepAsDraft(typed);
      setText((cur) => (cur === typed ? cur : joinText(typed, cur)));
      setSideError(sideRefusalKey(e));
    }
  };

  /** `now`: Ctrl+Enter (⌘+Enter), "send now" (spec 2026-12-02-send-now); an idle session gets it as usual. */
  const submit = async (now = false) => {
    // Sending while listening sends what the box shows now (interim words included) and turns the mic off.
    if (listening) speech.cancel();
    const typed = text.trim();
    if (edit && onEditSend) {
      if ((!typed && !edit.allowEmpty) || disabled) return;
      if (typed.length > MAX_MESSAGE_TEXT) return setTooLong(true);
      // the caller says why it failed; the text stays in the box
      await (now ? onEditSend(typed, { now: true }) : onEditSend(typed)).catch(() => {});
      return;
    }
    const batch = filesRef.current;
    if ((!typed && batch.length === 0) || disabled || uploading) return;
    // The hub refuses longer texts: say so here and keep the text in the box.
    if (typed.length > MAX_MESSAGE_TEXT) return setTooLong(true);
    setCommand(null);
    setSideError(null);
    const side = onSide ? sideQuestionOf(typed) : null;
    if (side !== null) {
      // Never a message, whatever is wrong with it: it would enter the conversation.
      if (side && batch.length > 0) return setSideError('ui.side.refused.files');
      clearFailure(true);
      setAsText(null);
      setText('');
      void runSide(typed, side);
      return;
    }
    if (batch.length === 0 && isSlashCommand(typed)) {
      if (onCommand) {
        const kind = classify(typed);
        if (kind !== 'app' && !(kind === 'screen' && onScreenCommand)) {
          setCommand({ kind, cmd: typed.split(' ')[0] }); // the text stays in the box
          return;
        }
        setText('');
        void runCommand(typed);
        return;
      }
      if (asText !== typed) {
        setAsText(typed); // asks once; the text stays in the box
        return;
      }
    }
    setAsText(null);
    if (batch.length === 0 || !onUpload) {
      if (!typed) return;
      setText('');
      void deliver(typed, false, now);
      return;
    }
    // Upload first; the text and the files stay in the box until every file is on the hub.
    setUploading(true);
    setAttachError(null);
    clearFailure(true); // the box still holds the text being sent; deliver() brings the failed one back
    const paths: string[] = [];
    try {
      for (const f of batch) {
        let stored = uploadedRef.current.get(f.id);
        if (stored === undefined) {
          stored = await onUpload(f.file);
          uploadedRef.current.set(f.id, stored);
        }
        paths.push(stored);
      }
    } catch (e) {
      if (!mounted.current) return; // the files are gone with the composer; the text is still the draft
      setUploading(false);
      if (statusOf(e) === 409) {
        clearFailure(); // its banner gives way to this one: the failed text joins the box
        const direction = versionOf(e);
        setFailure(direction ? { kind: 'version', direction } : { kind: 'disconnected' });
      } else setAttachError({ kind: 'upload' });
      return;
    }
    const body = withAttachments(typed, paths);
    if (!mounted.current) {
      // Switched chat during the upload: the message still goes to its session; its text is no draft anymore.
      if (loadDraft(sessionId).trim() === typed) saveDraft(sessionId, '');
      void (now ? onSend(body, { now: true }) : onSend(body)).catch(() => keepAsDraft(body));
      return;
    }
    setUploading(false);
    batch.forEach(revoke);
    uploadedRef.current.clear();
    filesRef.current = [];
    setFiles([]);
    setText('');
    void deliver(body, false, now);
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(e.clipboardData?.files ?? []);
    if (pasted.length === 0 || !onUpload) return;
    // Text wins (e.g. cells copied from a spreadsheet also carry an image): let the browser paste it.
    if (Array.from(e.clipboardData?.types ?? []).includes('text/plain')) return;
    e.preventDefault();
    addFiles(pasted);
  };
  const canDrop = Boolean(onUpload) && !disabled && !uploading;
  const onDragOver = (e: DragEvent<HTMLElement>) => {
    if (!canDrop || !hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  };
  const onDrop = (e: DragEvent<HTMLElement>) => {
    setDragging(false);
    if (!canDrop || !hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    addFiles(Array.from(e.dataTransfer.files ?? []));
  };

  const choose = (i: number) => {
    const c = menu[i];
    if (!c) return;
    const next = c.arg ? `${c.cmd} ` : c.cmd;
    setText(next);
    setMenuOff(next); // a full name: the list closes until the text changes
    setPick(0);
    ref.current?.focus();
  };
  /** A quick reply only fills the field (after what is typed); the user sends it with Enter. */
  const pickQuickReply = (reply: string) => {
    setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, '')} ${reply}` : reply));
    ref.current?.focus();
  };
  /** Puts the suggestion in the field, caret at the end; the user sends it with Enter (or edits it first). */
  const takeSuggestion = () => {
    if (!ghost) return;
    setText(ghost);
    const el = ref.current;
    el?.focus();
    setTimeout(() => el?.setSelectionRange(ghost.length, ghost.length), 0);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // While listening the box is read-only: Enter sends what was said, Esc stops to edit, nothing else applies.
    if (listening) {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopDictation();
      } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault();
        void submit(e.ctrlKey || e.metaKey);
      }
      return;
    }
    // Only with the field empty (no command list then): Tab or → takes the suggestion, Esc puts it away.
    if (ghost && !e.nativeEvent.isComposing && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === 'Tab' || e.key === 'ArrowRight') {
        e.preventDefault();
        takeSuggestion();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setDismissed(ghost);
        return;
      }
    }
    if (menu.length > 0 && !e.nativeEvent.isComposing) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = menu.length;
        setPick((p) => (Math.min(p, n - 1) + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOff(text);
        return;
      }
      const c = menu[Math.min(pick, menu.length - 1)];
      // Tab, or Enter on a name not typed in full, completes it; Enter on the full name sends it.
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && c.cmd !== text.trim())) {
        e.preventDefault();
        choose(Math.min(pick, menu.length - 1));
        return;
      }
    }
    if (e.key === 'Escape' && edit && onEditCancel) {
      e.preventDefault();
      onEditCancel();
      return;
    }
    // ↑/↓ recall is off while a queued message is in edit: it would replace the text being edited.
    if (!edit && recall.onKeyDown(e)) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      // Ctrl+Enter, or ⌘+Enter on macOS: send now, into the running turn (spec 2026-12-02-send-now).
      void submit(e.ctrlKey || e.metaKey);
    }
  };

  return (
    <footer
      className={`border-t bg-surface px-4 py-3 md:px-6 ${dragging ? 'border-accent ring-2 ring-inset ring-accent/40' : 'border-line'}`}
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {dragging && <p className="mb-2 text-sm font-semibold text-accent">{t('ui.composer.dropHere')}</p>}
      {attachError && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {attachError.kind === 'tooLarge'
            ? t('ui.composer.attachTooLarge', { name: attachError.name })
            : attachError.kind === 'tooMany'
              ? t('ui.composer.attachTooMany', { max: MAX_ATTACHMENTS })
              : t('ui.composer.attachFailed')}
        </p>
      )}
      {uploading && (
        <p role="status" className="mb-2 text-sm text-muted">
          {t('ui.composer.uploading')}
        </p>
      )}
      <PendingAttachments files={files} onRemove={removeFile} disabled={uploading} />
      {command && !(commandRejected && (command.kind === 'sent' || command.kind === 'sentScreen')) && (
        <p role={command.kind === 'sent' || command.kind === 'sentScreen' ? 'status' : 'alert'} className={`mb-2 text-sm ${command.kind === 'sent' || command.kind === 'sentScreen' ? 'text-muted' : 'text-danger'}`}>
          {command.kind === 'sent'
            ? t('ui.composer.commandSent', { cmd: command.cmd })
            : command.kind === 'sentScreen'
            ? t('ui.composer.commandScreenSent', { cmd: command.cmd })
            : command.kind === 'screen'
              ? t('ui.composer.commandScreen', { cmd: command.cmd, attach: `claude attach ${attachId ?? ''}`.trim() })
              : command.kind === 'terminal'
                ? t('ui.composer.commandTerminal', { cmd: command.cmd, attach: `claude attach ${attachId ?? ''}`.trim() })
                : command.kind === 'busy'
              ? t('ui.composer.commandBusy')
              : command.kind === 'terminalOpen'
                ? t('ui.composer.commandTerminalOpen')
              : command.kind === 'windows'
                ? t('ui.composer.commandWindows')
                : t('ui.composer.commandFailed')}
        </p>
      )}
      {sideError && (
        <p data-testid="side-refused" role="alert" className="mb-2 text-sm text-danger">
          {t(sideError)}
        </p>
      )}
      {tooLong && text.trim().length > MAX_MESSAGE_TEXT && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {t('ui.composer.tooLong', { n: text.trim().length.toLocaleString(lang), max: MAX_MESSAGE_TEXT.toLocaleString(lang) })}
        </p>
      )}
      {notice && !disabled && (
        <p data-testid="composer-notice" role="note" title={notice.title} className="mb-2 text-sm text-waiting-text">
          {notice.text}
        </p>
      )}
      {showTerminalHint && (
        <p data-testid="terminal-commands-hint" role="note" className="mb-2 text-sm text-muted">
          {t(typeof terminalHint === 'string' ? terminalHint : 'ui.chat.controlsTerminal')}
        </p>
      )}
      {asText !== null && asText === text.trim() && (
        <div role="alert" className="mb-2 flex flex-wrap items-center gap-2 text-sm text-waiting-text">
          <span>{t('ui.composer.slashInteractive', { cmd: asText.split(' ')[0] })}</span>
          <button type="button" onClick={() => void submit()} className="min-h-11 rounded-lg px-3 font-semibold underline">
            {t('ui.composer.sendAsText')}
          </button>
          <button type="button" onClick={() => setAsText(null)} className="min-h-11 rounded-lg px-3 underline">
            {t('ui.composer.cancel')}
          </button>
        </div>
      )}
      {edit && (
        <div data-testid="editing-queued" role="status" className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-queued-border bg-queued-bg px-3 text-sm">
          <span className="py-2 font-semibold">{t('ui.chat.queue.editingBanner')}</span>
          {edit.note && <span className="py-2 text-muted">{edit.note}</span>}
          <button type="button" onClick={onEditCancel} className="ml-auto min-h-11 rounded-lg px-3 underline">
            {t('ui.chat.queue.cancelEdit')}
          </button>
        </div>
      )}
      {listening && (
        <p data-testid="dictation-status" role="status" className="mb-2 flex items-center gap-2 text-sm font-semibold text-danger">
          <span aria-hidden="true" className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-danger" />
          </span>
          {t('ui.composer.voice.listening')}
          <span className="font-normal text-muted">{t('ui.composer.voice.listeningHint')}</span>
        </p>
      )}
      {call.notice && !inCall && (
        <p data-testid="call-notice" role="alert" className="mb-2 text-sm text-waiting-text">
          {t(`ui.call.ended.${call.notice}`)}
        </p>
      )}
      {speech.error && !listening && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {t(`ui.composer.voice.error.${speech.error}`)}
        </p>
      )}
      {failure?.kind === 'disconnected' && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {t('ui.composer.sendDisconnected')}
        </p>
      )}
      {failure?.kind === 'version' && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {t(failure.direction === 'older' ? 'ui.composer.sendOlderVersion' : 'ui.composer.sendNewerVersion')}
        </p>
      )}
      {failure?.kind === 'failed' && (
        <p role="alert" className="mb-2 flex items-center gap-2 text-sm text-danger">
          {t('ui.composer.sendFailed')}
          <button
            type="button"
            onClick={() => void deliver(failure.text, true)}
            className="min-h-11 rounded-lg px-3 font-semibold underline"
          >
            {t('ui.composer.retry')}
          </button>
        </p>
      )}
      {inCall && (
        <div className="flex items-end gap-2">
          <CallBar call={call} />
        </div>
      )}
      <div className="flex items-end gap-2" hidden={inCall}>
        {onUpload && (
          <>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              tabIndex={-1}
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
            <button
              type="button"
              aria-label={t('ui.composer.attach')}
              title={t('ui.composer.attach')}
              disabled={disabled || uploading || Boolean(edit)}
              onClick={() => picker.current?.click()}
              className="flex h-12 w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-field disabled:opacity-40"
            >
              <PaperclipIcon />
            </button>
          </>
        )}
        <div className="relative flex-1">
        {menu.length > 0 && (
          <ul
            ref={menuList}
            id={menuId}
            role="listbox"
            aria-label={t('ui.commands.label')}
            className="absolute bottom-full left-0 right-0 z-20 mb-2 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface py-1 shadow-lg"
          >
            {menu.map((c, i) => (
              <li
                key={c.cmd}
                id={`${menuId}-${i}`}
                role="option"
                aria-selected={i === Math.min(pick, menu.length - 1)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(i);
                }}
                className="cursor-pointer px-3 py-2 text-sm aria-selected:bg-selected hover:bg-field"
              >
                <span className="font-mono font-semibold text-ink">{c.cmd}</span>
                {c.arg && <span className="ml-1.5 font-mono text-xs text-muted">{t(c.arg)}</span>}
                <span className="block text-xs text-muted">{t(c.desc)}</span>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={ref}
          rows={1}
          style={{ lineHeight: `${LINE_PX}px`, overflowY: 'hidden' }}
          value={text}
          disabled={disabled}
          onChange={(e) => {
            if (speech.error) speech.clearError();
            if (call.notice) call.clearNotice();
            setText(e.target.value);
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          readOnly={uploading || listening}
          aria-label={t('ui.composer.placeholder', { name })}
          aria-controls={menu.length > 0 ? menuId : undefined}
          aria-activedescendant={menu.length > 0 ? `${menuId}-${Math.min(pick, menu.length - 1)}` : undefined}
          aria-autocomplete={onCommand ? 'list' : undefined}
          aria-describedby={ghost ? ghostId : undefined}
          placeholder={ghost ? '' : listening ? t('ui.composer.voice.speakNow') : blockedByQuestion ? t('ui.composer.answerPlaceholder') : disabled ? t('ui.composer.disconnectedPlaceholder') : t('ui.composer.placeholder', { name })}
          className={`block min-h-[46px] w-full resize-none rounded-xl border bg-surface px-3.5 py-3 text-[15px] text-ink outline-none disabled:bg-field ${listening ? 'border-danger ring-2 ring-danger/25' : 'border-field-border focus:border-accent focus:ring-2 focus:ring-accent/30'}`}
        />
        {ghost && (
          <>
            {/* Drawn over the empty field like a placeholder; the text itself takes a tap (mobile has no Tab). */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-start overflow-hidden rounded-xl border border-transparent px-3.5 py-3 text-[15px]">
              <span
                data-testid="composer-suggestion"
                title={t('ui.composer.suggestionTake')}
                onClick={takeSuggestion}
                style={{ lineHeight: `${LINE_PX}px` }}
                className="pointer-events-auto min-w-0 cursor-pointer truncate text-muted"
              >
                {ghost}
              </span>
            </div>
            <span id={ghostId} className="sr-only">
              {t('ui.composer.suggestionLabel', { text: ghost })}
            </span>
          </>
        )}
        </div>
        {speech.supported && (
          <button
            type="button"
            data-testid="dictate"
            aria-label={t(listening ? 'ui.composer.voice.stop' : 'ui.composer.voice.start')}
            title={t(listening ? 'ui.composer.voice.stop' : 'ui.composer.voice.start')}
            aria-pressed={listening}
            disabled={!listening && (disabled || uploading)}
            onClick={listening ? stopDictation : startDictation}
            className={`relative flex h-12 w-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-40 ${listening ? 'bg-danger text-accent-contrast' : 'text-muted hover:bg-field'}`}
          >
            {listening && <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-xl bg-danger opacity-30 motion-reduce:animate-none" />}
            <MicIcon className="relative" />
          </button>
        )}
        {voice && call.supported && (
          <button
            type="button"
            data-testid="call-start"
            aria-label={t('ui.call.start')}
            title={t('ui.call.start')}
            disabled={sessionOff || uploading || Boolean(edit)}
            onClick={startCall}
            className="flex h-12 w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-field disabled:opacity-40"
          >
            <WaveIcon />
          </button>
        )}
        {beforeSend}
        <button
          type="button"
          aria-label={t('ui.composer.send')}
          disabled={disabled || uploading || (!text.trim() && files.length === 0 && !edit?.allowEmpty)}
          onClick={() => void submit()}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-contrast disabled:opacity-40"
        >
          <SendIcon />
        </button>
      </div>
      {sessionOff ? (
        <p className="mt-2 rounded-lg bg-field px-3 py-2 text-[12.5px] text-muted">{disabledHint ?? t('ui.composer.disconnectedHint')}</p>
      ) : (
        <div className="mt-2 flex min-w-0 items-center gap-2">
          <QuickReplies disabled={disabled || uploading || listening || inCall} onPick={pickQuickReply} />
          {inCall ? (
            <p data-testid="call-hint" className="min-w-0 flex-1 truncate text-[11.5px] text-muted" title={t('ui.call.hint')}>
              {t('ui.call.hint')}
            </p>
          ) : ghost ? (
            <p data-testid="suggestion-hint" className="min-w-0 flex-1 truncate text-[11.5px] text-muted" title={t('ui.composer.suggestionHint')}>
              {t('ui.composer.suggestionHint')}
            </p>
          ) : (
            // A short hint that fits; the whole sentence is in the title and read by screen readers (design round 0.11.0).
            <p data-testid="composer-hint" className="flex min-w-0 flex-1 items-center gap-1.5 text-[11.5px] text-muted" title={t('ui.composer.hint')}>
              <span aria-hidden="true" className="min-w-0 truncate">
                {t('ui.composer.hintShort')}
              </span>
              <InfoIcon aria-hidden="true" width={14} height={14} className="shrink-0" />
              <span className="sr-only">{t('ui.composer.hint')}</span>
            </p>
          )}
          {controls}
        </div>
      )}
    </footer>
  );
}
