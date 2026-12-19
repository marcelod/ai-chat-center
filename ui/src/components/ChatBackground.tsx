import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { BackgroundScene, ChatBackground as Background } from '@shared/background';
import type { SessionView, Usage } from '@shared/types';
import { COLOR_CSS, GRADIENT_CSS } from './backgrounds';
import { CityScene } from './CityScene';
import { DeskScene } from './DeskScene';
import { AquariumScene } from './AquariumScene';
import { MineScene } from './MineScene';
import { OfficeScene } from './OfficeScene';
import { WeatherScene } from './WeatherScene';
import { useSceneView } from './useSceneView';

/**
 * The image of an image background as a blob: URL. The hub serves it only with the bearer token, which an
 * <img> or a CSS url() cannot send, so `load` fetches it; a new `file` (a new upload) fetches it again.
 * The URL is revoked when it is replaced or the view goes away.
 */
function useImageUrl(file: string | undefined, load: (() => Promise<Blob>) | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  // The caller passes a new function on every render: only a new file fetches again.
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    const fetchIt = loader.current;
    if (!file || !fetchIt || typeof URL.createObjectURL !== 'function') return;
    let made: string | null = null;
    let live = true;
    fetchIt().then(
      (blob) => {
        if (!live) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      () => {
        /* not loaded: the veil alone stays */
      },
    );
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [file]);
  return url;
}

/**
 * A scene background (spec 2026-12-10-scene-signals): what it draws comes from the session (context, agents,
 * model, waiting…), the account's 5-hour usage and the scene settings.
 */
function SceneBackground({ scene, session, usage }: { scene: BackgroundScene; session: SessionView; usage?: Usage }) {
  const view = useSceneView(scene, session, usage);
  if (scene === 'city') return <CityScene view={view} />;
  if (scene === 'desk') return <DeskScene view={view} />;
  if (scene === 'aquarium') return <AquariumScene view={view} />;
  if (scene === 'office') return <OfficeScene view={view} />;
  if (scene === 'mine') return <MineScene view={view} />;
  return <WeatherScene view={view} />;
}

/**
 * The conversation's background behind the message list, under a veil of the page colour for legibility. The
 * scenes follow the session and `usage` (the account's 5-hour usage).
 */
export function ChatBackground({ background, loadImage, session, usage }: { background: Background; loadImage?: () => Promise<Blob>; session: SessionView; usage?: Usage }) {
  const url = useImageUrl(background.kind === 'image' ? background.file : undefined, loadImage);
  let style: CSSProperties = {};
  let tag: string;
  if (background.kind === 'color') {
    style = { backgroundColor: COLOR_CSS[background.value] };
    tag = `color:${background.value}`;
  } else if (background.kind === 'gradient') {
    style = { backgroundImage: GRADIENT_CSS[background.value] };
    tag = `gradient:${background.value}`;
  } else if (background.kind === 'scene') {
    return (
      <div aria-hidden="true" data-testid="chat-background" data-background={`scene:${background.value}`} className="pointer-events-none absolute inset-0">
        <SceneBackground scene={background.value} session={session} usage={usage} />
        <div data-testid="chat-background-veil" className="chat-bg-veil chat-bg-veil-scene absolute inset-0" />
      </div>
    );
  } else {
    if (url) style = { backgroundImage: `url("${url}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
    tag = 'image';
  }
  return (
    <div aria-hidden="true" data-testid="chat-background" data-background={tag} className="pointer-events-none absolute inset-0" style={style}>
      <div data-testid="chat-background-veil" className="chat-bg-veil absolute inset-0" />
    </div>
  );
}
