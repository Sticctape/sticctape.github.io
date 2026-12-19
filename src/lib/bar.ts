// Shared "is the bar open?" state, refreshed every minute while the page is visible.
import { getBar } from './api';
import type { Bar } from './types';

type Listener = (bar: Bar | null, error?: unknown) => void;
const listeners = new Set<Listener>();
let current: Bar | null = null;
let lastError: unknown = null;
let inflight: Promise<Bar | null> | null = null;
let timer: number | undefined;

export function barState() {
  return current;
}

export function onBar(fn: Listener) {
  listeners.add(fn);
  if (current || lastError) fn(current, lastError);
  return () => listeners.delete(fn);
}

export function refreshBar(): Promise<Bar | null> {
  if (inflight) return inflight;
  inflight = getBar()
    .then(b => {
      current = b;
      lastError = null;
      return b;
    })
    .catch(err => {
      lastError = err;
      return current;
    })
    .finally(() => {
      inflight = null;
      for (const fn of listeners) fn(current, lastError);
    });
  return inflight;
}

export function setBarOpen(open: boolean) {
  current = { ...(current ?? { name: null, subtitle: null, description: null, opened_at: null }), open };
  for (const fn of listeners) fn(current, null);
}

export function startBarPolling(ms = 60000) {
  refreshBar();
  clearInterval(timer);
  timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') refreshBar();
  }, ms);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshBar();
  });
}
