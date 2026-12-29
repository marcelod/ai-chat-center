import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom has no scrollIntoView, and Chrome's returns a promise (since 154): an effect that returns it blanks the app
// when it unmounts, as React calls the promise as the cleanup. With it here, such an effect fails its tests.
if (typeof Element !== 'undefined') Element.prototype.scrollIntoView = (() => Promise.resolve()) as unknown as typeof Element.prototype.scrollIntoView;

afterEach(() => {
  cleanup();
  localStorage.clear();
});
