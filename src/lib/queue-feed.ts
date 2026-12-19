// Where the bar queue gets its data. Today: polling GET /queue every 5 s.
//
// The live transport (createSocketTransport) listens on the streeter-api WebSocket and refetches the
// snapshot whenever the hub announces a change. A slow poll keeps running as a safety net, and if the
// socket can't be opened (old API, blocked webview, network) the feed falls back to plain 5 s polling
// and retries the socket with backoff. The queue page only talks to `QueueFeed`.
import { API_BASE, getQueue, getQueueTicket } from './api';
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

/** Events the hub sends. Any change event triggers a refetch, so the payload shape isn't relied on. */
const CHANGE_EVENTS = new Set(['order.created', 'order.updated', 'bar.opened', 'bar.closed']);
const PING = '{"type":"ping"}';

export function socketUrl(ticket: string): string {
  const base = new URL(API_BASE, location.href);
  base.protocol = base.protocol === 'http:' ? 'ws:' : 'wss:';
  return `${base.href.replace(/\/+$/, '')}/queue/ws?ticket=${encodeURIComponent(ticket)}`;
}

export function createSocketTransport(): QueueTransport {
  const fast = createPollingTransport(5000); // used while the socket is down
  const slow = createPollingTransport(30000); // safety net while the socket is up
  let ws: WebSocket | null = null;
  let running = false;
  let retry = 0;
  let retryTimer: number | undefined;
  let pingTimer: number | undefined;
  let debounce: number | undefined;
  let mode: 'fast' | 'slow' | null = null;
  let snap: (s: QueueSnapshot) => void = () => {};
  let status: (s: FeedStatus, e?: unknown) => void = () => {};

  const usePolling = (next: 'fast' | 'slow') => {
    if (mode === next) return;
    (next === 'fast' ? slow : fast).stop();
    mode = next;
    // While the socket is live, polling results are snapshots only; the socket owns the status label.
    const target = next === 'fast' ? fast : slow;
    target.start(snap, next === 'fast' ? status : (st, e) => { if (st === 'reconnecting' || st === 'offline') status(st, e); else if (st === 'live' && ws?.readyState === WebSocket.OPEN) status('live'); });
  };

  const scheduleReconnect = () => {
    if (!running) return;
    clearTimeout(retryTimer);
    retryTimer = window.setTimeout(connect, Math.min(60000, 2000 * 2 ** retry++));
  };

  async function connect() {
    if (!running || ws) return;
    let ticket: string;
    try {
      ticket = (await getQueueTicket()).ticket;
    } catch (err) {
      // 401 is handled by api() (session cleared); anything else means no realtime: keep polling.
      usePolling('fast');
      scheduleReconnect();
      return;
    }
    if (!running) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(socketUrl(ticket));
    } catch {
      usePolling('fast');
      scheduleReconnect();
      return;
    }
    ws = socket;
    socket.addEventListener('open', () => {
      retry = 0;
      status('live');
      usePolling('slow');
      void slow.refresh();
      clearInterval(pingTimer);
      pingTimer = window.setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send(PING); }, 25000);
    });
    socket.addEventListener('message', ev => {
      let msg: { type?: string } | null = null;
      try { msg = JSON.parse(String(ev.data)); } catch { return; }
      if (msg?.type && CHANGE_EVENTS.has(msg.type)) {
        clearTimeout(debounce);
        debounce = window.setTimeout(() => void slow.refresh(), 150);
      }
    });
    socket.addEventListener('close', ev => {
      if (ws === socket) ws = null;
      clearInterval(pingTimer);
      if (!running) return;
      status('reconnecting');
      usePolling('fast');
      // 4001: the staff token behind the ticket expired. Polling will hit 401 and ask to sign in again.
      if (ev.code !== 4001) scheduleReconnect();
    });
  }

  const onVisible = () => {
    // Phones suspend sockets in the background; reconnect straight away when the page comes back.
    if (document.visibilityState === 'visible' && running && !ws) { retry = 0; clearTimeout(retryTimer); void connect(); }
  };

  return {
    start(onSnapshot, onStatus) {
      snap = onSnapshot;
      status = onStatus;
      running = true;
      status('connecting');
      usePolling('fast'); // show data immediately, even before the socket opens
      document.addEventListener('visibilitychange', onVisible);
      void connect();
    },
    stop() {
      running = false;
      clearTimeout(retryTimer);
      clearTimeout(debounce);
      clearInterval(pingTimer);
      document.removeEventListener('visibilitychange', onVisible);
      fast.stop();
      slow.stop();
      mode = null;
      const s = ws;
      ws = null;
      s?.close(1000);
    },
    refresh: () => (mode === 'slow' ? slow.refresh() : fast.refresh()),
  };
}

export type QueueFeed = QueueTransport;

export function createQueueFeed(): QueueFeed {
  // Realtime over WebSocket, with polling as the fallback (see createSocketTransport).
  return createSocketTransport();
}
