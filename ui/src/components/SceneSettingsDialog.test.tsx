import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { LangProvider } from '../i18n';
import { closeSceneSettings, openSceneSettings, SceneSettingsHost } from './SceneSettingsDialog';
import { readSceneSettings } from './sceneSettings';
import { previewSceneStage } from './useSceneView';
import { BackgroundPicker } from './BackgroundPicker';

function setup() {
  render(
    <LangProvider lang="en">
      <SceneSettingsHost />
    </LangProvider>,
  );
}

const open = (scene?: Parameters<typeof openSceneSettings>[0]) => act(() => openSceneSettings(scene));

beforeEach(() => {
  localStorage.clear();
  act(() => {
    previewSceneStage(null);
    closeSceneSettings();
  });
});

describe('scene settings dialog', () => {
  it('opens from anywhere and closes with Escape', async () => {
    setup();
    expect(screen.queryByRole('dialog')).toBeNull();
    open();
    expect(screen.getByRole('dialog', { name: 'Scenes' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the same settings in every scene by default; off, each scene has its own', async () => {
    setup();
    open('desk');
    const same = screen.getByRole('switch', { name: /Use the same settings in every scene/ });
    expect(same).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('group', { name: 'Scene' })).toBeNull();
    await userEvent.click(same);
    const tabs = screen.getByRole('group', { name: 'Scene' });
    expect(within(tabs).getByRole('button', { name: 'Desk' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(tabs).getByRole('button', { name: 'City' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Working agents/ }));
    const s = readSceneSettings();
    expect(s.same).toBe(false);
    expect(s.perScene.city.drivers.agents).toBe(false);
    expect(s.perScene.desk.drivers.agents).toBe(true);
  });

  it('at least one driver: the last one ticked cannot be unticked', async () => {
    setup();
    open();
    await userEvent.click(screen.getByRole('checkbox', { name: /Working agents/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /5-hour usage/ }));
    expect(screen.getByRole('checkbox', { name: /Context/ })).toBeDisabled();
    expect(readSceneSettings().shared.drivers).toEqual({ context: true, agents: false, usage: false });
    expect(screen.queryByRole('group', { name: /5-hour usage \(%\)/ })).toBeNull();
  });

  it('limits: a valid list is saved, a bad one is shown and not saved, and back to default', async () => {
    setup();
    open();
    const context = screen.getByRole('group', { name: 'Context (%)' });
    const first = within(context).getByRole('spinbutton', { name: 'Stage 1 from' });
    await userEvent.clear(first);
    await userEvent.type(first, '30');
    expect(readSceneSettings().shared.context).toEqual([30, 65, 80, 90]);
    await userEvent.clear(first);
    await userEvent.click(first);
    await userEvent.paste('70');
    expect(screen.getByRole('alert')).toHaveTextContent('above the one before');
    expect(readSceneSettings().shared.context).toEqual([30, 65, 80, 90]);
    await userEvent.click(screen.getByRole('button', { name: 'Back to default' }));
    expect(readSceneSettings().shared.context).toEqual([45, 65, 80, 90]);
    expect(within(screen.getByRole('group', { name: 'Context (%)' })).getByRole('spinbutton', { name: 'Stage 1 from' })).toHaveValue(45);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reactions are switches shared by every scene', async () => {
    setup();
    open();
    const cold = screen.getByRole('switch', { name: /Cold cache/ });
    expect(cold).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(cold);
    expect(readSceneSettings().reactions.cold).toBe(false);
  });

  it('the preview shows a stage, and a second click stops it', async () => {
    setup();
    open();
    const two = screen.getByRole('button', { name: 'Show stage 2' });
    await userEvent.click(two);
    expect(two).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(two);
    expect(two).toHaveAttribute('aria-pressed', 'false');
  });

  it('the background picker opens it on the conversation\'s scene', async () => {
    render(
      <LangProvider lang="en">
        <SceneSettingsHost />
        <BackgroundPicker current={{ kind: 'scene', value: 'aquarium' }} onSelect={async () => {}} onUpload={async () => {}} onClose={() => {}} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Adjust scenes…' }));
    await userEvent.click(screen.getByRole('switch', { name: /Use the same settings in every scene/ }));
    expect(within(screen.getByRole('group', { name: 'Scene' })).getByRole('button', { name: 'Aquarium' })).toHaveAttribute('aria-pressed', 'true');
  });
});
