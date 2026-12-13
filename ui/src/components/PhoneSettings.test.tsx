import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LangProvider } from '../i18n';
import { PhoneSettings } from './PhoneSettings';

const me = (o = {}) => vi.fn(async () => ({ id: 'd', name: 'p', expiresAt: 0, push: false, vapidKey: 'KEY', ...o }));

describe('⚙ on a paired phone', () => {
  it('turns push on with the hub key and says what the push service sees', async () => {
    const setPush = vi.fn(async () => 'on' as const);
    const deps = { me: me(), setPush, forget: vi.fn(async () => {}), supported: () => true };
    const user = userEvent.setup();
    render(
      <LangProvider lang="en">
        <PhoneSettings deps={deps} />
      </LangProvider>,
    );
    const sw = await screen.findByRole('switch', { name: 'Notifications with the app closed' });
    expect(screen.getByText(/never its content/)).toBeInTheDocument();
    await vi.waitFor(() => expect(sw).not.toBeDisabled());
    await user.click(sw);
    expect(setPush).toHaveBeenCalledWith(true, 'KEY');
    expect(deps.me).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
  });

  it('a browser without push (or a refused permission) says so', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <LangProvider lang="en">
        <PhoneSettings deps={{ me: me(), setPush: vi.fn(), forget: vi.fn(async () => {}), supported: () => false }} />
      </LangProvider>,
    );
    expect(await screen.findByText(/add the app to the Home Screen first/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Notifications with the app closed' })).toBeDisabled();
    unmount();
    render(
      <LangProvider lang="en">
        <PhoneSettings deps={{ me: me(), setPush: vi.fn(async () => 'denied' as const), forget: vi.fn(async () => {}), supported: () => true }} />
      </LangProvider>,
    );
    const sw = await screen.findByRole('switch', { name: 'Notifications with the app closed' });
    await vi.waitFor(() => expect(sw).not.toBeDisabled());
    await user.click(sw);
    expect(await screen.findByText(/Blocked by the browser/)).toBeInTheDocument();
  });
});
