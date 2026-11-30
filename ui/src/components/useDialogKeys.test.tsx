import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useDialogKeys } from './useDialogKeys';

function Page({ onEscape }: { onEscape: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useDialogKeys(box, onEscape);
  return (
    <>
      <button type="button">behind</button>
      <div ref={box} role="dialog" aria-modal="true">
        <button type="button">first</button>
        <button type="button" disabled>
          off
        </button>
        <input aria-label="middle" />
        <input type="hidden" />
        <button type="button" tabIndex={-1}>
          skipped
        </button>
        <button type="button">last</button>
      </div>
      <button type="button">after</button>
    </>
  );
}

describe('useDialogKeys', () => {
  it('Tab from the last element goes back to the first; Shift+Tab from the first goes to the last', async () => {
    render(<Page onEscape={() => {}} />);
    const user = userEvent.setup();
    screen.getByRole('button', { name: 'first' }).focus();
    await user.tab();
    expect(screen.getByRole('textbox', { name: 'middle' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'last' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'first' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'last' })).toHaveFocus();
  });

  it('focus that fell outside the dialog comes back in on Tab, and Escape still closes', async () => {
    const onEscape = vi.fn();
    render(<Page onEscape={onEscape} />);
    const user = userEvent.setup();
    screen.getByRole('button', { name: 'behind' }).focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'first' })).toHaveFocus();
    screen.getByRole('button', { name: 'after' }).focus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'last' })).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });
});
