import { useEffect, useState } from 'react';
import { isDaytime } from './scene';

/** Day or night on the computer's clock, checked again every minute. */
export function useDaytime(now: () => Date): boolean {
  const [day, setDay] = useState(() => isDaytime(now()));
  useEffect(() => {
    const id = setInterval(() => setDay(isDaytime(now())), 60_000);
    return () => clearInterval(id);
  }, [now]);
  return day;
}

/** True while the app's page is hidden: a scene's animations pause. */
export function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return hidden;
}

export const defaultNow = () => new Date();
