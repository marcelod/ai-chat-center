import { useState } from 'react';
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { ChangelogEntry } from '@shared/changelog';
import { LangProvider } from '../i18n';
import { ChangelogView, WhatsNewCard } from './WhatsNew';
import { LAST_SEEN_VERSION_KEY, useWhatsNew } from '../whatsNew';
import { SettingsPage } from './SettingsMenu';
import { SessionList } from './SessionList';

/** The ⚙ button and the Settings page it opens, as App wires them (design round 0.12.0). */
function OpenSettings(props: Omit<Parameters<typeof SettingsPage>[0], 'onClose' | 'onLanguage'> & { onLanguage?: Parameters<typeof SettingsPage>[0]['onLanguage'] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)}>
        Settings
      </button>
      {open && <SettingsPage onLanguage={() => {}} {...props} onClose={() => setOpen(false)} />}
    </>
  );
}


// Backlog idea 23: "What's new" after an update.

const en = ({ children }: { children: ReactNode }) => <LangProvider lang="en">{children}</LangProvider>;

describe('WhatsNewCard', () => {
  it('says the version, opens the notes and dismisses', async () => {
    const onOpen = vi.fn();
    const onDismiss = vi.fn();
    render(<WhatsNewCard version="0.8.10" onOpen={onOpen} onDismiss={onDismiss} />, { wrapper: en });
    const card = screen.getByTestId('whats-new-card');
    expect(card.textContent).toContain('Updated to 0.8.10');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: "See what's new" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('in Portuguese', () => {
    render(
      <LangProvider lang="pt-BR">
        <WhatsNewCard version="0.9.0" onOpen={() => {}} onDismiss={() => {}} />
      </LangProvider>,
    );
    expect(screen.getByTestId('whats-new-card').textContent).toContain('Atualizado para 0.9.0');
    expect(screen.getByRole('button', { name: 'Ver novidades' })).toBeInTheDocument();
  });
});

const entries: ChangelogEntry[] = [
  { version: '0.8.10', body: '- **Ten** changed' },
  { version: '0.8.9', body: '- Nine' },
  { version: '0.8.3', body: '- Three' },
];

describe('ChangelogView', () => {
  it('shows the entries after `from` up to `to`, newest first, as Markdown', async () => {
    render(<ChangelogView load={async () => entries} from="0.8.3" to="0.8.10" />, { wrapper: en });
    const headings = await screen.findAllByRole('heading', { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual(['0.8.10', '0.8.9']);
    expect(screen.getByText('Ten').tagName).toBe('STRONG');
    expect(screen.queryByText('Three')).toBeNull();
  });

  it('from null: the whole history', async () => {
    render(<ChangelogView load={async () => entries} from={null} to="0.8.10" />, { wrapper: en });
    expect((await screen.findAllByRole('heading', { level: 3 })).map((h) => h.textContent)).toEqual(['0.8.10', '0.8.9', '0.8.3']);
  });

  it('an empty range says so; a failed load says so', async () => {
    const { unmount } = render(<ChangelogView load={async () => []} from="0.8.3" to="0.8.10" />, { wrapper: en });
    expect(await screen.findByText('No notes for these versions.')).toBeInTheDocument();
    unmount();
    render(<ChangelogView load={() => Promise.reject(new Error('x'))} from={null} to="0.8.10" />, { wrapper: en });
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load what's new.");
  });
});

describe('useWhatsNew', () => {
  it('fresh install: stores the version, no card', () => {
    const { result } = renderHook(() => useWhatsNew('0.8.3'));
    expect(result.current.card).toBeNull();
    expect(localStorage.getItem(LAST_SEEN_VERSION_KEY)).toBe('0.8.3');
  });

  it('nothing while the hub version is not known yet', () => {
    const { result } = renderHook(() => useWhatsNew(undefined));
    expect(result.current.card).toBeNull();
    expect(localStorage.getItem(LAST_SEEN_VERSION_KEY)).toBeNull();
  });

  it('a newer version shows the card; closing it stores the version', () => {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, '0.8.9');
    const { result } = renderHook(() => useWhatsNew('0.8.10'));
    expect(result.current.card).toEqual({ version: '0.8.10', from: '0.8.9' });
    act(() => result.current.dismiss());
    expect(result.current.card).toBeNull();
    expect(localStorage.getItem(LAST_SEEN_VERSION_KEY)).toBe('0.8.10');
  });

  it('opening returns the range and stores the version', () => {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, '0.8.3');
    const { result } = renderHook(() => useWhatsNew('0.8.10'));
    let range: unknown;
    act(() => {
      range = result.current.open();
    });
    expect(range).toEqual({ from: '0.8.3', to: '0.8.10' });
    expect(result.current.card).toBeNull();
    expect(localStorage.getItem(LAST_SEEN_VERSION_KEY)).toBe('0.8.10');
  });

  it('equal or lower: nothing', () => {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, '0.9.0');
    const { result } = renderHook(() => useWhatsNew('0.8.10'));
    expect(result.current.card).toBeNull();
    expect(localStorage.getItem(LAST_SEEN_VERSION_KEY)).toBe('0.9.0');
  });

  it('the hub changing version while the app is open shows the card without a reload', () => {
    const { result, rerender } = renderHook(({ v }) => useWhatsNew(v), { initialProps: { v: '0.8.9' as string | undefined } });
    expect(result.current.card).toBeNull();
    rerender({ v: '0.8.10' });
    expect(result.current.card).toEqual({ version: '0.8.10', from: '0.8.9' });
  });
});

describe("What's new in the settings menu", () => {
  it('a link next to the version opens the full history and closes the menu', async () => {
    const onWhatsNew = vi.fn();
    render(<OpenSettings version="0.8.3" onWhatsNew={onWhatsNew} />, { wrapper: en });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByTestId('app-version').textContent).toBe('AI Chat Center 0.8.3');
    await user.click(screen.getByRole('button', { name: "What's new" }));
    expect(onWhatsNew).toHaveBeenCalledTimes(1);
    // A page, not a menu: it stays while the notes open in the side panel.
    expect(screen.getByTestId('app-version')).toBeInTheDocument();
  });
});

describe('the card in the list footer', () => {
  const list = (collapsed: boolean) =>
    render(
      <SessionList
        connected={[]}
        others={[]}
        unread={{}}
        selectedId={null}
        onSelect={() => {}}
        collapsed={collapsed}
        whatsNew={<WhatsNewCard version="0.8.10" onOpen={() => {}} onDismiss={() => {}} />}
      />,
      { wrapper: en },
    );
  it('shows in the list', () => {
    list(false);
    expect(screen.getByTestId('whats-new-card')).toBeInTheDocument();
  });
  it('not in the collapsed list', () => {
    list(true);
    expect(screen.queryByTestId('whats-new-card')).toBeNull();
  });
});
