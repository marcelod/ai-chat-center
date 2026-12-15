import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LangProvider } from '../i18n';
import { Dialog, btnDanger, btnPrimary, btnSecondary } from './Dialog';
import { BACKDROP_GRACE_MS } from './useBackdropClose';

// Design round 0.11.0 (spec 2026-12-14-design-round, P5): one dialog for the whole app.

afterEach(() => vi.restoreAllMocks());

const show = (props: Partial<Parameters<typeof Dialog>[0]> = {}) => {
  const onClose = vi.fn();
  const r = render(
    <LangProvider lang="en">
      <Dialog
        title="Delete it?"
        subtitle="It cannot be undone."
        onClose={onClose}
        footer={
          <>
            <button type="button" className={btnSecondary}>
              Cancel
            </button>
            <button type="button" className={btnDanger}>
              Delete
            </button>
          </>
        }
        {...props}
      >
        <p>Body text</p>
      </Dialog>
    </LangProvider>,
  );
  return { ...r, onClose };
};

describe('Dialog', () => {
  it('a modal named by its title, described by its subtitle, with × in the corner and the buttons in a footer', () => {
    show();
    const dialog = screen.getByRole('dialog', { name: 'Delete it?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('It cannot be undone.');
    expect(screen.getByRole('heading', { level: 3, name: 'Delete it?' })).toHaveClass('text-lg', 'font-semibold');
    const close = screen.getByRole('button', { name: 'Close this window' });
    expect(close.querySelector('svg')).not.toBeNull();
    const footer = screen.getByRole('button', { name: 'Delete' }).parentElement as HTMLElement;
    expect(footer).toHaveClass('border-t', 'justify-end');
    expect([...footer.children].map((b) => b.textContent)).toEqual(['Cancel', 'Delete']);
  });

  it('× and Escape close it; not while it is busy', async () => {
    const { onClose, unmount } = show();
    await userEvent.click(screen.getByRole('button', { name: 'Close this window' }));
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();
    const busy = show({ closable: false, busy: true });
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Close this window' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(busy.onClose).not.toHaveBeenCalled();
  });

  it('a click on the backdrop closes it, unless backdropCloses is off', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    const { onClose, container, unmount } = show();
    t = BACKDROP_GRACE_MS + 10;
    const backdrop = container.querySelector('.fixed') as HTMLElement;
    fireEvent.mouseDown(backdrop, { detail: 1 });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(screen.getByText('Body text'), { detail: 1 });
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    t = 0;
    const other = show({ backdropCloses: false });
    t = BACKDROP_GRACE_MS + 10;
    fireEvent.mouseDown(other.container.querySelector('.fixed') as HTMLElement, { detail: 1 });
    expect(other.onClose).not.toHaveBeenCalled();
  });

  it('as a form, Enter in a field submits it; an alertdialog keeps its role; a custom close label', async () => {
    const onSubmit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    render(
      <LangProvider lang="en">
        <Dialog
          title="New"
          onClose={() => {}}
          onSubmit={onSubmit}
          role="alertdialog"
          closeLabel="Close"
          footer={
            <button type="submit" className={btnPrimary}>
              Start
            </button>
          }
        >
          <input aria-label="Name" />
        </Dialog>
      </LangProvider>,
    );
    expect(screen.getByRole('alertdialog').tagName).toBe('FORM');
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Name'), 'x{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe('the app dialogs use it', () => {
  it('New session, Stopped sessions, Cold cache and Delete schedule share the title, × and footer', async () => {
    const { NewSessionDialog } = await import('./NewSessionDialog');
    const { StoppedSessionsDialog } = await import('./StoppedSessionsDialog');
    const { ColdCacheDialog } = await import('./ColdCacheDialog');
    const { ConfirmDelete } = await import('./ScheduleDialogs');
    const cases = [
      <NewSessionDialog key="n" loadFolders={async () => []} browse={async () => ({ path: '/', parent: null, entries: [], truncated: false })} onStart={async () => {}} onClose={() => {}} />,
      <StoppedSessionsDialog key="s" load={async () => []} remove={async () => {}} onClose={() => {}} />,
      <ColdCacheDialog key="c" tokens={120_000} onConfirm={() => {}} onCancel={() => {}} />,
      <ConfirmDelete key="d" name="Changelog" onCancel={() => {}} onConfirm={async () => {}} />,
    ];
    for (const c of cases) {
      const { unmount } = render(<LangProvider lang="en">{c}</LangProvider>);
      const dialog = screen.getByRole(c.key === 'c' ? 'alertdialog' : 'dialog');
      expect(dialog.querySelector('h3')).toHaveClass('text-lg');
      expect(dialog.querySelector('[data-dialog-close]')).not.toBeNull();
      expect(dialog.querySelector('.border-t.justify-end')).not.toBeNull();
      unmount();
    }
  });
});
