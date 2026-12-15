import { useState } from 'react';
import { useT } from '../i18n';
import { CopyIcon } from './icons';

/** A command to run in a terminal, with a copy button (`claude attach`, `claude --resume`, the `/cc` options). */
export function CopyCommand({ cmd, title, bullet, testId }: { cmd: string; title: string; bullet: boolean; testId: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(cmd);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* no clipboard: the command is on screen */
    }
  };
  return (
    <span className="flex min-w-0 items-baseline gap-1 font-mono" data-testid={testId}>
      {bullet && (
        <span aria-hidden="true" className="hidden md:inline">
          {'· '}
        </span>
      )}
      <span title={title} className="truncate">
        {cmd}
      </span>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={t('ui.chat.attachCopy', { cmd })}
        title={t('ui.chat.attachCopy', { cmd })}
        className="inline-flex items-center self-center rounded px-1 text-accent hover:bg-field"
      >
        {copied ? <span className="underline">{t('ui.chat.attachCopied')}</span> : <CopyIcon width={13} height={13} />}
      </button>
    </span>
  );
}
