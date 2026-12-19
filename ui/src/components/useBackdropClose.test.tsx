import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LangProvider } from '../i18n';
import { BACKDROP_GRACE_MS, useBackdropClose } from './useBackdropClose';
import { BackgroundPicker } from './BackgroundPicker';
import { StoppedSessionsDialog } from './StoppedSessionsDialog';

afterEach(() => vi.restoreAllMocks());

function Dialog({ onClose, enabled = true }: { onClose: () => void; enabled?: boolean }) {
  const down = useBackdropClose(onClose, enabled);
  return (
    <div data-testid="backdrop" onMouseDown={down}>
      <div data-testid="panel" />
    </div>
  );
}

describe('closing a dialog on its backdrop', () => {
  it('not right after it opened (the click that opened it), nor on the second press of a double click', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000);
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} />);
    fireEvent.mouseDown(screen.getByTestId('backdrop'));
    now.mockReturnValue(1_000 + BACKDROP_GRACE_MS - 1);
    fireEvent.mouseDown(screen.getByTestId('backdrop'));
    now.mockReturnValue(10_000);
    fireEvent.mouseDown(screen.getByTestId('backdrop'), { detail: 2 });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByTestId('backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('only a press on the backdrop itself, and only while enabled', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    const onClose = vi.fn();
    const { rerender } = render(<Dialog onClose={onClose} enabled={false} />);
    now.mockReturnValue(10_000);
    fireEvent.mouseDown(screen.getByTestId('backdrop'));
    fireEvent.mouseDown(screen.getByTestId('panel'));
    expect(onClose).not.toHaveBeenCalled();
    rerender(<Dialog onClose={onClose} enabled />);
    fireEvent.mouseDown(screen.getByTestId('panel'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('the background picker opened by a double click stays open; a later press outside closes it', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000);
    const onClose = vi.fn();
    render(
      <LangProvider lang="en">
        <BackgroundPicker current={undefined} onSelect={async () => {}} onUpload={async () => {}} onClose={onClose} />
      </LangProvider>,
    );
    const backdrop = screen.getByRole('dialog').parentElement!;
    fireEvent.mouseDown(backdrop, { detail: 2 });
    expect(onClose).not.toHaveBeenCalled();
    now.mockReturnValue(5_000);
    fireEvent.mouseDown(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the stopped sessions dialog too', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000);
    const onClose = vi.fn();
    render(
      <LangProvider lang="en">
        <StoppedSessionsDialog load={async () => []} remove={async () => {}} onClose={onClose} />
      </LangProvider>,
    );
    const backdrop = screen.getByRole('dialog').parentElement!;
    fireEvent.mouseDown(backdrop);
    expect(onClose).not.toHaveBeenCalled();
    now.mockReturnValue(5_000);
    fireEvent.mouseDown(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
