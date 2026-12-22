import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LangProvider } from '../i18n';
import { Composer, LINE_PX, MAX_HEIGHT, MAX_LINES, PAD_PX } from './Composer';
import { FakeRecognition, installSpeech, installSynth } from '../speechMock';
import type { CallSession } from '../useVoiceCall';
import { saveDraft } from '../drafts';

let scroll = 46;
vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => scroll);
// 1px border on each side: offsetHeight - clientHeight = 2
vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => 48);
vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 46);
afterEach(() => {
  scroll = 46;
});

const box = () => screen.getByRole('textbox') as HTMLTextAreaElement;
function setup() {
  render(
    <LangProvider lang="en">
      <Composer sessionId="s" name="x" disabled={false} onSend={async () => {}} />
    </LangProvider>,
  );
}

describe('Composer growth', () => {
  it('grows with content, caps at 8 lines, and shrinks back after sending', async () => {
    setup();
    const user = userEvent.setup();
    expect(MAX_HEIGHT).toBe(MAX_LINES * LINE_PX + 2 * PAD_PX);
    scroll = 120;
    await user.type(box(), 'a');
    expect(box().style.height).toBe('122px'); // + border
    expect(box().style.overflowY).toBe('hidden');
    scroll = 900;
    await user.type(box(), 'b');
    expect(box().style.height).toBe(`${MAX_HEIGHT + 2}px`);
    expect(box().style.overflowY).toBe('auto');
    scroll = 46;
    await user.type(box(), '{Enter}');
    expect(box().value).toBe('');
    expect(box().style.height).toBe('48px');
    expect(box().style.overflowY).toBe('hidden');
  });

  it('recalculates the height when the textarea width changes', async () => {
    let cb: (() => void) | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(c: () => void) {
          cb = c;
        }
        observe() {}
        disconnect() {}
      },
    );
    try {
      setup();
      await userEvent.setup().type(box(), 'a');
      expect(box().style.height).toBe('48px');
      scroll = 120; // narrower textarea: the same text now wraps
      act(() => cb?.());
      expect(box().style.height).toBe('122px');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the send button as tall as a one-line textarea', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Send' })).toHaveClass('h-12');
  });
});

describe('Composer drafts', () => {
  const mount = (id: string, onSend: (t: string) => Promise<void> = async () => {}) => (
    <LangProvider lang="en">
      <Composer key={id} sessionId={id} name="x" disabled={false} onSend={onSend} />
    </LangProvider>
  );

  it('keeps the draft per session across switching and reload', async () => {
    sessionStorage.clear();
    const user = userEvent.setup();
    const { rerender, unmount } = render(mount('a'));
    await user.type(box(), 'hello a');
    rerender(mount('b'));
    expect(box().value).toBe('');
    await user.type(box(), 'hello b');
    rerender(mount('a'));
    expect(box().value).toBe('hello a');
    expect(sessionStorage.getItem('acc.draft.a')).toBe('hello a');
    unmount();
    render(mount('b'));
    expect(box().value).toBe('hello b');
  });

  it('clears the draft on send and removes the key when emptied', async () => {
    sessionStorage.clear();
    const user = userEvent.setup();
    render(mount('a'));
    await user.type(box(), 'x{Enter}');
    expect(box().value).toBe('');
    expect(sessionStorage.getItem('acc.draft.a')).toBeNull();
  });

  it('a message longer than the hub accepts is not sent: it stays in the box with a warning', async () => {
    sessionStorage.clear();
    const send = vi.fn(async () => {});
    render(mount('a', send));
    fireEvent.change(box(), { target: { value: 'x'.repeat(32_001) } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect((await screen.findByRole('alert')).textContent).toMatch(/32[.,]?000/);
    expect(send).not.toHaveBeenCalled();
    expect(box().value).toHaveLength(32_001);
    fireEvent.change(box(), { target: { value: 'x'.repeat(32_000) } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the text when the send is rejected as disconnected (409)', async () => {
    sessionStorage.clear();
    const user = userEvent.setup();
    render(mount('a', () => Promise.reject(Object.assign(new Error('409'), { status: 409 }))));
    await user.type(box(), 'keep{Enter}');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(box().value).toBe('keep');
    expect(sessionStorage.getItem('acc.draft.a')).toBe('keep');
  });

  it('a send that fails after switching chat keeps the text as that chat\'s draft', async () => {
    sessionStorage.clear();
    const user = userEvent.setup();
    let fail!: (e: Error) => void;
    const onSend = () => new Promise<void>((_, reject) => (fail = reject));
    const { rerender } = render(mount('fa', onSend));
    await user.type(box(), 'lost?{Enter}');
    rerender(mount('fb'));
    await act(async () => fail(new Error('500')));
    rerender(mount('fa'));
    expect(box().value).toBe('lost?');
  });

  it('a failed send keeps the text when the chat is switched while the retry banner shows', async () => {
    sessionStorage.clear();
    const user = userEvent.setup();
    const { rerender } = render(mount('fc', () => Promise.reject(new Error('500'))));
    await user.type(box(), 'retry me{Enter}');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(box().value).toBe('');
    rerender(mount('fd'));
    rerender(mount('fc'));
    expect(box().value).toBe('retry me');
  });

  // Review 0.6.11: sending another message used to drop the failed one (its text lived only in the banner).
  describe('a failed send is never lost by the next one', () => {
    const fail500 = () => Promise.reject(new Error('500'));
    it('the failed text goes back to the box when another message is sent', async () => {
      sessionStorage.clear();
      const user = userEvent.setup();
      const sent: string[] = [];
      let n = 0;
      render(mount('n1', async (t) => (n++ === 0 ? fail500() : void sent.push(t))));
      await user.type(box(), 'first{Enter}');
      expect(await screen.findByRole('alert')).toBeTruthy();
      await user.type(box(), 'second{Enter}');
      expect(sent).toEqual(['second']);
      expect(box().value).toBe('first');
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('when the next send fails too, the box keeps the first and the banner retries the second', async () => {
      sessionStorage.clear();
      const user = userEvent.setup();
      const onSend = vi.fn(fail500);
      render(mount('n2', onSend));
      await user.type(box(), 'first{Enter}');
      expect(await screen.findByRole('alert')).toBeTruthy();
      await user.type(box(), 'second{Enter}');
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(box().value).toBe('first');
      await user.click(screen.getByRole('button', { name: 'Retry' }));
      expect(onSend).toHaveBeenLastCalledWith('second');
    });

    it('when the next send is refused as disconnected (409), the box keeps both texts', async () => {
      sessionStorage.clear();
      const user = userEvent.setup();
      let n = 0;
      render(mount('n3', () => (n++ === 0 ? fail500() : Promise.reject(Object.assign(new Error('409'), { status: 409 })))));
      await user.type(box(), 'first{Enter}');
      expect(await screen.findByRole('alert')).toBeTruthy();
      await user.type(box(), 'second{Enter}');
      await vi.waitFor(() => expect(box().value).toBe('first\n\nsecond'));
      expect(screen.getByText('This session is disconnected', { exact: false })).toBeTruthy();
    });

    it('a slash command sent meanwhile leaves the retry banner up', async () => {
      sessionStorage.clear();
      const user = userEvent.setup();
      const onCommand = vi.fn(async () => {});
      render(
        <LangProvider lang="en">
          <Composer sessionId="n5" name="x" disabled={false} onSend={fail500} onCommand={onCommand} />
        </LangProvider>,
      );
      await user.type(box(), 'first{Enter}');
      expect(await screen.findByRole('button', { name: 'Retry' })).toBeTruthy();
      await user.type(box(), '/compact{Enter}');
      await vi.waitFor(() => expect(onCommand).toHaveBeenCalledWith('/compact'));
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    });

    it('retry sends the failed text without putting it back in the box', async () => {
      sessionStorage.clear();
      const user = userEvent.setup();
      let n = 0;
      const onSend = vi.fn((_t: string) => (n++ === 0 ? fail500() : Promise.resolve()));
      render(mount('n4', onSend));
      await user.type(box(), 'first{Enter}');
      await user.click(await screen.findByRole('button', { name: 'Retry' }));
      expect(onSend).toHaveBeenLastCalledWith('first');
      expect(box().value).toBe('');
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('works in memory when sessionStorage throws', async () => {
    const spy = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      const user = userEvent.setup();
      const { rerender } = render(mount('m1'));
      await user.type(box(), 'mem');
      rerender(mount('m2'));
      rerender(mount('m1'));
      expect(box().value).toBe('mem');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('Composer attachments', () => {
  const MB = 1024 * 1024;
  const file = (name: string, type = 'text/plain', size?: number) => {
    const f = new File(['data'], name, { type });
    if (size !== undefined) Object.defineProperty(f, 'size', { value: size });
    return f;
  };
  type Upload = (f: File) => Promise<string>;
  function mountA(
    o: { onSend?: (t: string) => Promise<void>; onUpload?: Upload | null; lang?: 'en' | 'pt-BR'; id?: string } = {},
  ) {
    const onSend = vi.fn(o.onSend ?? (async () => {}));
    const onUpload = o.onUpload === null ? undefined : vi.fn(o.onUpload ?? (async (f: File) => `/h/att/s/0123456789abcdef-${f.name}`));
    const r = render(
      <LangProvider lang={o.lang ?? 'en'}>
        <Composer sessionId={o.id ?? 'att'} name="x" disabled={false} onSend={onSend} onUpload={onUpload} />
      </LangProvider>,
    );
    const input = r.container.querySelector('input[type="file"]') as HTMLInputElement | null;
    return { ...r, onSend, onUpload, input };
  }
  const chips = () => screen.queryAllByRole('listitem');
  const created: string[] = [];
  const revoked: string[] = [];
  beforeEach(() => {
    sessionStorage.clear();
    created.length = 0;
    revoked.length = 0;
    let n = 0;
    // jsdom has no object URLs.
    Object.assign(URL, {
      createObjectURL: () => {
        const u = `blob:test/${++n}`;
        created.push(u);
        return u;
      },
      revokeObjectURL: (u: string) => void revoked.push(u),
    });
  });
  afterEach(() => {
    const u = URL as unknown as Record<string, unknown>;
    delete u.createObjectURL;
    delete u.revokeObjectURL;
  });

  it('the attach button picks files: chips with name and size, an image thumbnail, each removable', async () => {
    const user = userEvent.setup();
    const { input } = mountA();
    expect(screen.getByRole('button', { name: 'Attach files' })).toBeInTheDocument();
    await user.upload(input!, [file('shot.png', 'image/png', 2 * MB), file('notes.txt', 'text/plain', 1500)]);
    expect(chips()).toHaveLength(2);
    expect(within(chips()[0]).getByText('shot.png')).toBeInTheDocument();
    expect(within(chips()[0]).getByText('2.0 MB')).toBeInTheDocument();
    expect(chips()[0].querySelector('img')?.getAttribute('src')).toBe('blob:test/1');
    expect(within(chips()[1]).getByText('notes.txt')).toBeInTheDocument();
    expect(within(chips()[1]).getByText('1.5 KB')).toBeInTheDocument();
    expect(chips()[1].querySelector('img')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Remove shot.png' }));
    expect(chips()).toHaveLength(1);
    expect(revoked).toEqual(['blob:test/1']);
  });

  it('sending uploads the files first, then sends the text with one [Attachment: path] line per file', async () => {
    const user = userEvent.setup();
    const { input, onSend, onUpload } = mountA();
    await user.upload(input!, [file('a.png', 'image/png'), file('b.txt')]);
    await user.type(box(), 'look{Enter}');
    expect(onUpload).toHaveBeenCalledTimes(2);
    expect(onSend).toHaveBeenCalledWith('look\n[Attachment: /h/att/s/0123456789abcdef-a.png]\n[Attachment: /h/att/s/0123456789abcdef-b.txt]');
    expect(chips()).toHaveLength(0);
    expect(box().value).toBe('');
    expect(revoked).toEqual(['blob:test/1']);
  });

  it('a message may be only attachments', async () => {
    const user = userEvent.setup();
    const { input, onSend } = mountA();
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();
    await user.upload(input!, [file('only.pdf', 'application/pdf')]);
    expect(send).toBeEnabled();
    await user.click(send);
    expect(onSend).toHaveBeenCalledWith('[Attachment: /h/att/s/0123456789abcdef-only.pdf]');
  });

  it('refuses a file over 20 MB and more than 10 files, with clear errors (en and pt-BR)', async () => {
    const user = userEvent.setup();
    const { input, unmount } = mountA();
    await user.upload(input!, [file('huge.mov', 'video/mp4', 20 * MB + 1), file('ok.txt')]);
    expect(screen.getByRole('alert')).toHaveTextContent('huge.mov is larger than 20 MB');
    expect(chips()).toHaveLength(1);
    await user.upload(input!, Array.from({ length: 10 }, (_, i) => file(`f${i}.txt`)));
    expect(screen.getByRole('alert')).toHaveTextContent('At most 10 files per message');
    expect(chips()).toHaveLength(10);
    unmount();
    const pt = mountA({ lang: 'pt-BR', id: 'att-pt' });
    await user.upload(pt.input!, [file('grande.zip', 'application/zip', 21 * MB)]);
    expect(screen.getByRole('alert')).toHaveTextContent('grande.zip tem mais de 20 MB');
  });

  it('Ctrl+V of files from the clipboard attaches them instead of pasting text', () => {
    mountA();
    const f = file('image.png', 'image/png');
    const ev = fireEvent.paste(box(), { clipboardData: { files: [f], types: ['Files'], getData: () => '' } });
    expect(ev).toBe(false); // default prevented
    expect(chips()).toHaveLength(1);
    expect(within(chips()[0]).getByText('image.png')).toBeInTheDocument();
  });

  it('a paste with text and files pastes the text and attaches nothing', () => {
    mountA();
    const ev = fireEvent.paste(box(), {
      clipboardData: { files: [file('cell.png', 'image/png')], types: ['text/plain', 'Files'], getData: (k: string) => (k === 'text/plain' ? 'cell' : '') },
    });
    expect(ev).toBe(true); // left to the browser
    expect(chips()).toHaveLength(0);
  });

  it('a text-only paste is left to the browser', () => {
    mountA();
    const ev = fireEvent.paste(box(), { clipboardData: { files: [], types: ['text/plain'], getData: () => 'hi' } });
    expect(ev).toBe(true);
    expect(chips()).toHaveLength(0);
  });

  it('dropping files on the message box attaches them', () => {
    const { container } = mountA();
    const footer = container.querySelector('footer')!;
    const dt = { files: [file('dropped.txt')], types: ['Files'] };
    fireEvent.dragOver(footer, { dataTransfer: dt });
    fireEvent.drop(footer, { dataTransfer: dt });
    expect(chips()).toHaveLength(1);
    expect(within(chips()[0]).getByText('dropped.txt')).toBeInTheDocument();
  });

  it('a failed upload keeps the text and the files and says so; nothing is sent', async () => {
    const user = userEvent.setup();
    const { input, onSend } = mountA({ onUpload: async () => Promise.reject(new Error('500')) });
    await user.upload(input!, [file('a.txt')]);
    await user.type(box(), 'hey{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not upload the attachments');
    expect(onSend).not.toHaveBeenCalled();
    expect(box().value).toBe('hey');
    expect(chips()).toHaveLength(1);
  });

  it('retrying after a partial upload failure does not upload again the files already stored', async () => {
    const user = userEvent.setup();
    let failB = true;
    const { input, onSend, onUpload } = mountA({
      id: 'retry',
      onUpload: async (f) => {
        if (f.name === 'b.txt' && failB) {
          failB = false;
          throw new Error('500');
        }
        return `/h/${f.name}`;
      },
    });
    await user.upload(input!, [file('a.txt'), file('b.txt')]);
    await user.type(box(), 'hey{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not upload the attachments');
    expect(onSend).not.toHaveBeenCalled();
    box().focus();
    await user.keyboard('{Enter}');
    expect(onUpload!.mock.calls.map(([f]) => f.name)).toEqual(['a.txt', 'b.txt', 'b.txt']);
    expect(onSend).toHaveBeenCalledWith('hey\n[Attachment: /h/a.txt]\n[Attachment: /h/b.txt]');
  });

  it('an upload refused as disconnected (409) shows the disconnected error', async () => {
    const user = userEvent.setup();
    const { input } = mountA({ onUpload: async () => Promise.reject(Object.assign(new Error('409'), { status: 409, code: 'session-disconnected' })) });
    await user.upload(input!, [file('a.txt')]);
    await user.type(box(), '{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('This session is disconnected');
    expect(chips()).toHaveLength(1);
  });

  it('a failed text survives the next message with a file: banner kept during the upload, then back in the box', async () => {
    const user = userEvent.setup();
    let n = 0;
    const { input, onSend } = mountA({ id: 'ff', onSend: async () => (n++ === 0 ? Promise.reject(new Error('500')) : undefined) });
    await user.type(box(), 'first{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not send the message.');
    await user.upload(input!, [file('a.txt')]);
    await user.type(box(), 'with file{Enter}');
    await vi.waitFor(() => expect(onSend).toHaveBeenLastCalledWith('with file\n[Attachment: /h/att/s/0123456789abcdef-a.txt]'));
    expect(box().value).toBe('first');
  });

  it('a failed text survives an upload refused as disconnected (409)', async () => {
    const user = userEvent.setup();
    const { input } = mountA({
      id: 'fg',
      onSend: () => Promise.reject(new Error('500')),
      onUpload: async () => Promise.reject(Object.assign(new Error('409'), { status: 409, code: 'session-disconnected' })),
    });
    await user.type(box(), 'first{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not send the message.');
    await user.upload(input!, [file('a.txt')]);
    await user.type(box(), 'with file{Enter}');
    expect(await screen.findByText('This session is disconnected')).toBeTruthy();
    expect(box().value).toBe('first\n\nwith file');
  });

  it('the text draft still works while files are attached', async () => {
    const user = userEvent.setup();
    const { input } = mountA({ id: 'dr' });
    await user.upload(input!, [file('a.txt')]);
    await user.type(box(), 'draft');
    expect(sessionStorage.getItem('acc.draft.dr')).toBe('draft');
  });

  it('without an upload handler there is no attach button and a paste of files is ignored', () => {
    const { input } = mountA({ onUpload: null });
    expect(screen.queryByRole('button', { name: 'Attach files' })).toBeNull();
    expect(input).toBeNull();
    fireEvent.paste(box(), { clipboardData: { files: [file('a.png', 'image/png')], types: ['Files'], getData: () => '' } });
    expect(chips()).toHaveLength(0);
  });
});

// Spec 2026-12-02-next-message-suggestion: Claude Code's suggestion as grey text in the empty field.
describe('Composer next-message suggestion', () => {
  let k = 0;
  function mountS(props: Partial<Parameters<typeof Composer>[0]> = {}) {
    const onSend = vi.fn(async () => {});
    const sid = `sg${++k}`;
    const ui = (p: Partial<Parameters<typeof Composer>[0]>) => (
      <LangProvider lang="en">
        <Composer sessionId={sid} name="x" disabled={false} onSend={onSend} suggestion="run the tests" {...props} {...p} />
      </LangProvider>
    );
    const r = render(ui({}));
    return { onSend, rerender: (p: Partial<Parameters<typeof Composer>[0]>) => r.rerender(ui(p)) };
  }
  const ghost = () => screen.queryByTestId('composer-suggestion');

  it('shows the suggestion in the empty field, as text, described for screen readers, with its hint', () => {
    mountS({ suggestion: '<b>run</b> the tests' });
    expect(ghost()?.textContent).toBe('<b>run</b> the tests');
    expect(ghost()?.querySelector('b')).toBeNull();
    expect(box().placeholder).toBe('');
    const desc = document.getElementById(box().getAttribute('aria-describedby')!);
    expect(desc?.textContent).toBe('Claude Code suggests: <b>run</b> the tests. Press Tab to use it.');
    expect(screen.getByTestId('suggestion-hint').textContent).toMatch(/Tab/);
  });

  it('Tab fills the field without sending; Enter then sends it', async () => {
    const { onSend } = mountS();
    const user = userEvent.setup();
    box().focus();
    await user.keyboard('{Tab}');
    expect(box().value).toBe('run the tests');
    expect(document.activeElement).toBe(box());
    expect(onSend).not.toHaveBeenCalled();
    expect(ghost()).toBeNull();
    await user.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith('run the tests');
  });

  it('→ fills the field too, and a tap (click) on the grey text', async () => {
    mountS();
    const user = userEvent.setup();
    box().focus();
    await user.keyboard('{ArrowRight}');
    expect(box().value).toBe('run the tests');
    await user.clear(box());
    await user.click(ghost()!);
    expect(box().value).toBe('run the tests');
  });

  it('typing hides it (and the usual hint is back); emptying the field brings it back; Esc puts it away', async () => {
    mountS();
    const user = userEvent.setup();
    await user.type(box(), 'n');
    expect(ghost()).toBeNull();
    expect(screen.queryByTestId('suggestion-hint')).toBeNull();
    expect(box().placeholder).toBe('Message x…');
    await user.keyboard('{Tab}'); // an ordinary Tab now: nothing filled
    expect(box().value).toBe('n');
    await user.clear(box());
    expect(ghost()).not.toBeNull();
    box().focus();
    await user.keyboard('{Escape}');
    expect(ghost()).toBeNull();
    expect(box().value).toBe('');
  });

  it('without a suggestion the field is as before: placeholder, no description, Tab leaves the field', async () => {
    mountS({ suggestion: undefined });
    expect(ghost()).toBeNull();
    expect(box().placeholder).toBe('Message x…');
    expect(box().getAttribute('aria-describedby')).toBeNull();
    const user = userEvent.setup();
    box().focus();
    await user.keyboard('{Tab}');
    expect(box().value).toBe('');
    expect(document.activeElement).not.toBe(box());
  });

  it('↑ still recalls the last message sent', async () => {
    mountS({ history: ['earlier message'] });
    const user = userEvent.setup();
    box().focus();
    await user.keyboard('{ArrowUp}');
    expect(box().value).toBe('earlier message');
    expect(ghost()).toBeNull();
  });

  it('not shown while a queued message is in edit, nor in a disabled field', () => {
    const { rerender } = mountS({ edit: { key: 'm1', text: 'queued text' }, onEditSend: vi.fn(async () => {}), onEditCancel: vi.fn() });
    expect(ghost()).toBeNull();
    expect(box().value).toBe('queued text');
    rerender({ edit: null, disabled: true });
    expect(ghost()).toBeNull();
    rerender({ edit: null, disabled: false, blockedByQuestion: true });
    expect(ghost()).toBeNull();
  });

  it('Tab in the `/` command list keeps completing the command', async () => {
    mountS({ onCommand: vi.fn(async () => {}) });
    const user = userEvent.setup();
    await user.type(box(), '/comp');
    expect(ghost()).toBeNull();
    await user.keyboard('{Tab}');
    expect(box().value).toBe('/compact '); // the completed name, ready for its argument
  });
});

describe('Composer dictation', () => {
  let undo: (() => void) | undefined;
  beforeEach(() => saveDraft('dict', '')); // the box text is kept as the conversation's draft
  afterEach(() => {
    undo?.();
    undo = undefined;
  });
  const mic = () => screen.getByTestId('dictate');
  const mount = (onSend: (t: string, o?: { now?: boolean }) => Promise<void> = async () => {}, lang: 'en' | 'pt-BR' = 'en', props: Partial<Parameters<typeof Composer>[0]> = {}) =>
    render(
      <LangProvider lang={lang}>
        <Composer sessionId="dict" name="x" disabled={false} onSend={onSend} {...props} />
      </LangProvider>,
    );

  it('has no microphone where the browser cannot recognise speech', () => {
    mount();
    expect(screen.queryByTestId('dictate')).toBeNull();
    cleanup();
    undo = installSpeech({ secure: false });
    mount();
    expect(screen.queryByTestId('dictate')).toBeNull();
  });

  it('shows what is said in the box, after what was typed, and stops to edit', async () => {
    undo = installSpeech();
    const onSend = vi.fn(async () => {});
    mount(onSend);
    const user = userEvent.setup();
    await user.type(box(), 'Note:  ');
    await user.click(mic());
    expect(mic()).toHaveAttribute('aria-pressed', 'true');
    expect(mic()).toHaveAccessibleName('Stop dictating');
    expect(screen.getByTestId('dictation-status')).toHaveTextContent('Listening…');
    expect(box()).toHaveAttribute('readonly');
    const r = FakeRecognition.last;
    expect(r.lang).toBe('en-US');
    act(() => r.say(['fix the', false]));
    expect(box().value).toBe('Note: fix the');
    act(() => r.say(['fix the tests', true]));
    expect(box().value).toBe('Note: fix the tests');
    await user.click(mic());
    expect(r.stopped).toBe(true);
    expect(screen.queryByTestId('dictation-status')).toBeNull();
    expect(box()).not.toHaveAttribute('readonly');
    expect(box()).toHaveFocus();
    act(() => r.end());
    await user.type(box(), ' please');
    expect(box().value).toBe('Note: fix the tests please');
    expect(onSend).not.toHaveBeenCalled(); // silence or stopping never sends
  });

  it('Send while listening stops and sends what the box shows, interim words included', async () => {
    undo = installSpeech();
    const onSend = vi.fn(async () => {});
    mount(onSend);
    const user = userEvent.setup();
    await user.click(mic());
    const r = FakeRecognition.last;
    act(() => r.say(['run the build', true], [' now', false]));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend).toHaveBeenCalledWith('run the build now');
    expect(r.aborted).toBe(true);
    expect(box().value).toBe('');
    expect(mic()).toHaveAttribute('aria-pressed', 'false');
    act(() => r.say(['run the build now please', true])); // a late result after sending is dropped
    expect(box().value).toBe('');
  });

  it('Enter while listening sends; Esc stops and keeps the text', async () => {
    undo = installSpeech();
    const onSend = vi.fn(async () => {});
    mount(onSend);
    const user = userEvent.setup();
    await user.click(mic());
    act(() => FakeRecognition.last.say(['first', true]));
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(FakeRecognition.last.stopped).toBe(true);
    expect(box().value).toBe('first');
    act(() => FakeRecognition.last.end());
    await user.click(mic());
    act(() => FakeRecognition.last.say(['second', false]));
    expect(box().value).toBe('first second');
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('first second');
  });

  it('a late result after stop does not overwrite what the person typed', async () => {
    undo = installSpeech();
    mount();
    const user = userEvent.setup();
    await user.click(mic());
    const r = FakeRecognition.last;
    act(() => r.say(['hello', false]));
    await user.click(mic());
    await user.type(box(), '!');
    act(() => r.say(['hello world', true]));
    expect(box().value).toBe('hello!');
  });

  it('recognises Portuguese when the app is in Portuguese', async () => {
    undo = installSpeech();
    mount(undefined, 'pt-BR');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ditar uma mensagem' }));
    expect(FakeRecognition.last.lang).toBe('pt-BR');
  });

  it('says why dictation stopped, and the message goes away on typing', async () => {
    undo = installSpeech();
    mount();
    const user = userEvent.setup();
    await user.click(mic());
    act(() => FakeRecognition.last.fail('not-allowed'));
    expect(screen.getByRole('alert')).toHaveTextContent('The microphone is blocked');
    expect(mic()).toHaveAttribute('aria-pressed', 'false');
    await user.type(box(), 'a');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is off while the session is disconnected, and turns off when it disconnects', async () => {
    undo = installSpeech();
    const view = mount();
    await userEvent.setup().click(mic());
    const r = FakeRecognition.last;
    view.rerender(
      <LangProvider lang="en">
        <Composer sessionId="dict" name="x" disabled onSend={async () => {}} />
      </LangProvider>,
    );
    expect(r.aborted).toBe(true);
    expect(mic()).toBeDisabled();
  });
});

describe('Composer call mode', () => {
  let undo: (() => void) | undefined;
  beforeEach(() => saveDraft('call', ''));
  afterEach(() => {
    undo?.();
    undo = undefined;
  });
  const session: CallSession = { state: 'idle', queued: 0, events: [] };
  const mount = (props: Partial<Parameters<typeof Composer>[0]> = {}) =>
    render(
      <LangProvider lang="en">
        <Composer sessionId="call" name="x" disabled={false} onSend={async () => {}} voice={{ session }} {...props} />
      </LangProvider>,
    );

  it('has a call button only with speech recognition, speech synthesis and the call data', () => {
    undo = installSpeech();
    mount();
    expect(screen.queryByTestId('call-start')).toBeNull(); // no speechSynthesis
    cleanup();
    installSynth();
    mount({ voice: undefined });
    expect(screen.queryByTestId('call-start')).toBeNull();
    cleanup();
    mount();
    expect(screen.getByTestId('call-start')).toHaveAccessibleName('Voice call: talk to Claude, replies read aloud');
  });

  it('the call bar takes the place of the box; End leaves the draft as it was', async () => {
    undo = installSpeech();
    const synth = installSynth();
    mount();
    const user = userEvent.setup();
    await user.type(box(), 'draft');
    await user.click(screen.getByTestId('call-start'));
    const bar = screen.getByTestId('call-bar');
    expect(bar).toBeVisible();
    expect(screen.getByTestId('call-badge')).toHaveTextContent('In call · 00:00');
    expect(screen.getByTestId('call-state')).toHaveTextContent('Claude speaking…');
    expect(screen.getByTestId('call-end')).toHaveFocus();
    expect(screen.getByTestId('call-hint')).toHaveTextContent('A pause sends what you said');
    expect(synth.saying).toBe('Go ahead.');
    act(() => synth.finish());
    await act(async () => {});
    expect(screen.getByTestId('call-state')).toHaveTextContent('Listening…');
    act(() => FakeRecognition.last.say(['hello there', false]));
    expect(screen.getByTestId('call-heard')).toHaveTextContent('“hello there”');
    await user.click(screen.getByTestId('call-end'));
    expect(screen.queryByTestId('call-bar')).toBeNull();
    expect(box()).toBeVisible();
    expect(box().value).toBe('draft');
    expect(FakeRecognition.last.aborted).toBe(true);
  });

  it('Esc ends the call', async () => {
    undo = installSpeech();
    installSynth();
    mount();
    fireEvent.click(screen.getByTestId('call-start'));
    expect(screen.getByTestId('call-bar')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('call-bar')).toBeNull();
  });

  it('a tap on the bar while Claude speaks interrupts and listens', async () => {
    undo = installSpeech();
    const synth = installSynth();
    mount();
    fireEvent.click(screen.getByTestId('call-start'));
    fireEvent.click(screen.getByTestId('call-bar'));
    expect(synth.queue).toEqual([]);
    expect(screen.getByTestId('call-state')).toHaveTextContent('Listening…');
    expect(FakeRecognition.last.started).toBe(true);
  });

  it('starting a call turns dictation off', async () => {
    undo = installSpeech();
    installSynth();
    mount();
    fireEvent.click(screen.getByTestId('dictate'));
    const dictation = FakeRecognition.last;
    expect(screen.getByTestId('dictation-status')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('call-start'));
    expect(dictation.aborted).toBe(true);
    expect(screen.queryByTestId('dictation-status')).toBeNull();
  });

  it('switching conversation (unmount) ends the call', async () => {
    undo = installSpeech();
    const synth = installSynth();
    const view = mount();
    fireEvent.click(screen.getByTestId('call-start'));
    act(() => synth.finish());
    await act(async () => {});
    const rec = FakeRecognition.last;
    view.unmount();
    expect(rec.aborted).toBe(true);
  });

  it('says on screen why the call ended by itself, until the person types', async () => {
    undo = installSpeech();
    installSynth();
    const view = mount();
    fireEvent.click(screen.getByTestId('call-start'));
    view.rerender(
      <LangProvider lang="en">
        <Composer sessionId="call" name="x" disabled onSend={async () => {}} voice={{ session: { ...session, state: 'disconnected' } }} />
      </LangProvider>,
    );
    expect(screen.getByTestId('call-notice')).toHaveTextContent('The session disconnected. Call ended.');
    expect(screen.queryByTestId('call-bar')).toBeNull();
  });
});
