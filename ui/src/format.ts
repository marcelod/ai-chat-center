import type { ChatEvent, SessionView } from '@shared/types';
import type { Language } from './api';
import type { T } from './i18n';

export function initials(name: string): string {
  const parts = name.split(/[\s\-_./]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function formatTime(iso: string, lang: Language, t: T, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days <= 0) return d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  if (days === 1) return t('ui.yesterday');
  if (days <= 6) return d.toLocaleDateString(lang, { weekday: 'short' });
  return d.toLocaleDateString(lang, { day: 'numeric', month: 'short' });
}

/** An exact time, for details: "14:32" today, "2 Dec, 14:32" before. */
export function formatWhen(iso: string, lang: Language): string {
  const d = new Date(iso);
  const time = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(lang, time) : d.toLocaleString(lang, { day: 'numeric', month: 'short', ...time });
}

export function eventPreview(e: ChatEvent | undefined, t: T): string {
  if (!e) return t('ui.noMessages');
  switch (e.kind) {
    case 'user': {
      const files = e.attachments?.length ? `📎 ${e.attachments.join(', ')}` : '';
      const text = e.shell ? `! ${e.text}` : e.text || files || (e.images ? t('ui.chat.image') : '');
      return `${t('ui.you')}: ${text}`;
    }
    case 'assistant':
      return e.text;
    case 'agent':
      return `${e.from || t('ui.chat.agent')}: ${e.text}`;
    case 'recap':
      return `${t('ui.chat.recap')}: ${e.text}`;
    case 'toAgent':
      return `→ ${e.to || t('ui.chat.agent')}: ${e.blocked ? `(${t('ui.chat.notRun')}) ` : ''}${e.text}`;
    case 'actions':
      return e.items[e.items.length - 1]?.summary ?? '';
    case 'question':
      return e.questions[0]?.question ?? '';
    case 'notice':
      return t(`ui.notice.${e.code}`);
  }
}

export function previewText(s: SessionView, t: T): string {
  if (s.state === 'waiting') return t(s.waitingKind === 'question' ? 'ui.question.waiting' : 'ui.waiting');
  // A Resume that went on in a copy: "type /cc again" would send the person to the wrong conversation.
  if (s.state === 'disconnected') return t(s.continuedAs ? 'ui.continuedPreview' : 'ui.disconnected');
  return eventPreview(s.lastEvent, t).replace(/\s+/g, ' ').trim();
}

/** How long ago `iso` was, short: "now", "4 min", "6 h", "3 d" (the overview panel, spec 2026-12-02-overview-panel). */
export function formatAgo(iso: string, t: T, now = Date.now()): string {
  const ms = now - Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return t('ui.overview.ago.now');
  if (mins < 60) return t('ui.overview.ago.minutes', { n: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t('ui.overview.ago.hours', { n: hours });
  return t('ui.overview.ago.days', { n: Math.floor(hours / 24) });
}

/** A running time, short: "45 s", "12 min", "1 h 05". */
export function formatDuration(ms: number, t: T): string {
  const secs = Math.max(0, Math.floor(ms / 1000));
  if (secs < 60) return t('ui.overview.duration.seconds', { n: secs });
  const mins = Math.floor(secs / 60);
  if (mins < 60) return t('ui.overview.duration.minutes', { n: mins });
  return t('ui.overview.duration.hours', { h: Math.floor(mins / 60), m: String(mins % 60).padStart(2, '0') });
}
