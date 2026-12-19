// Where the bar queue gets its data. Today: polling GET /queue every 5 s.
//
// ============================================================================================
// PHASE 4 SEAM (realtime): a WebSocket transport for GET /api/v2/queue/ws will implement the same
// `QueueTransport` interface below and replace `createPollingTransport` in `createQueueFeed()`.
// Expected shape: obtain a one-time ticket, open the socket, emit a full `QueueSnapshot` on connect
// and on every change, call `onStatus('reconnecting')` on drop and fall back to polling if the socket
// cannot be opened. Nothing else in the queue page needs to change: it only talks to `QueueFeed`.
// Do not implement it here; the API side is being built separately.
// ============================================================================================
import { getQueue } from './api';
import type { QueueSnapshot } from './types';

export type FeedStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface QueueTransport {
  start(onSnapshot: (s: QueueSnapshot) => void, onStatus: (s: FeedStatus, error?: unknown) => void): void;
  stop(): void;
  /** Ask for fresh data now, e.g. right after a status change. */
  refresh(): Promise<void>;
}

export function createPollingTransport(intervalMs = 5000): QueueTransport {
  let timer: number | undefined;
  let running = false;
  let failures = 0;
  let snap: (s: QueueSnapshot) => void = () => {};
  let status: (s: FeedStatus, e?: unknown) => void = () => {};
  let inflight: Promise<void> | null = null;

  const fetchOnce = () => {
    if (inflight) return inflight;
    inflight = getQueue()
      .then(s => {
        failures = 0;
        status('live');
        snap(s);
      })
      .catch(err => {
        failures++;
        status(failures > 2 ? 'offline' : 'reconnecting', err);
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  };

  const loop = async () => {
    if (!running) return;
    if (document.visibilityState === 'visible') await fetchOnce();
    // Back off gently while the API is unreachable (max 30 s).
    const wait = failures ? Math.min(30000, intervalMs * 2 ** Math.min(failures, 3)) : intervalMs;
    timer = window.setTimeout(loop, wait);
  };

  const onVisible = () => {
    if (document.visibilityState === 'visible' && running) fetchOnce();
  };

  return {
    start(onSnapshot, onStatus) {
      snap = onSnapshot;
      status = onStatus;
      running = true;
      status('connecting');
      document.addEventListener('visibilitychange', onVisible);
      loop();
    },
    stop() {
      running = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    },
    refresh: fetchOnce,
  };
}

export type QueueFeed = QueueTransport;

export function createQueueFeed(): QueueFeed {
  // PHASE 4 SEAM: return createSocketTransport() here when /api/v2/queue/ws is live (keep polling as fallback).
  return createPollingTransport(5000);
}
