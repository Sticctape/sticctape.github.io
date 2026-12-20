// Where the bar queue gets its data (POS v2: GET /queue?v=2 plus the QueueHub WebSocket).
//
// The socket delivers change events (round.created, item.updated, round.updated, bar.updated). Known events are
// handed to the page to apply straight away; anything else (unknown types, legacy order.* events, malformed
// payloads) triggers a refetch. A slow poll keeps running as a safety net while the socket is up, and if the
// socket can't be opened (old API, blocked webview, network) the feed falls back to 5 s polling and retries the
// socket with backoff. The queue page only talks to `QueueFeed`.
import { API_BASE, getQueueTicket } from './api';
import type { QueueEventV2, QueueV2 } from './pos-types';
import { fetchQueueV2 } from './queue-model';

export type FeedStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';
export type FeedEvent = QueueEventV2 | { type: string; [k: string]: unknown };

export interface FeedHandlers {
  snapshot: (s: QueueV2) => void;
  /** A live event. The page applies it, or calls refresh() if it can't. */
  event: (e: FeedEvent) => void;
  status: (s: FeedStatus, error?: unknown) => void;
}

export interface QueueFeed {
  start(handlers: FeedHandlers): void;
  stop(): void;
  /** Ask for fresh data now, e.g. after a conflict or an event the page couldn't apply. */
  refresh(): Promise<void>;
  /** When the last good snapshot arrived (ms), for the "last updated" line while reconnecting. */
  lastOk(): number;
}

interface Poller {
  start(snap: (s: QueueV2) => void, status: (s: FeedStatus, e?: unknown) => void): void;
  stop(): void;
  refresh(): Promise<void>;
}

let lastOkAt = 0;

function createPoller(intervalMs: number): Poller {
  let timer: number | undefined;
  let running = false;
  let failures = 0;
  let snap: (s: QueueV2) => void = () => {};
  let status: (s: FeedStatus, e?: unknown) => void = () => {};
  let inflight: Promise<void> | null = null;

  const fetchOnce = () => {
    if (inflight) return inflight;
    inflight = fetchQueueV2()
      .then(s => {
        failures = 0;
        lastOkAt = Date.now();
        status('live');
        snap(s);
      })
      .catch(err => {
        failures++;
        status(failures > 2 ? 'offline' : 'reconnecting', err);
      })
      .finally(() => { inflight = null; });
    return inflight;
  };

  const loop = async () => {
    if (!running) return;
    if (document.visibilityState === 'visible') await fetchOnce();
    if (!running) return;
    // Back off gently while the API is unreachable (max 30 s).
    const wait = failures ? Math.min(30000, intervalMs * 2 ** Math.min(failures, 3)) : intervalMs;
    timer = window.setTimeout(loop, wait);
  };
  const onVisible = () => { if (document.visibilityState === 'visible' && running) void fetchOnce(); };

  return {
    start(s, st) {
      snap = s;
      status = st;
      if (running) return;
      running = true;
      document.addEventListener('visibilitychange', onVisible);
      void loop();
    },
    stop() {
      running = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    },
    refresh: fetchOnce,
  };
}

const PING = '{"type":"ping"}';
const QUIET = new Set(['ping', 'pong', 'hello', 'welcome']);

export function socketUrl(ticket: string): string {
  const base = new URL(API_BASE, location.href);
  base.protocol = base.protocol === 'http:' ? 'ws:' : 'wss:';
  return `${base.href.replace(/\/+$/, '')}/queue/ws?ticket=${encodeURIComponent(ticket)}`;
}

export function createQueueFeed(): QueueFeed {
  const fast = createPoller(5000); // used while the socket is down
  const slow = createPoller(30000); // safety net while the socket is up
  let ws: WebSocket | null = null;
  let running = false;
  let retry = 0;
  let retryTimer: number | undefined;
  let pingTimer: number | undefined;
  let debounce: number | undefined;
  let mode: 'fast' | 'slow' | null = null;
  let h: FeedHandlers = { snapshot: () => {}, event: () => {}, status: () => {} };

  const usePolling = (next: 'fast' | 'slow') => {
    if (mode === next) return;
    (next === 'fast' ? slow : fast).stop();
    mode = next;
    // While the socket is live, polling only reports trouble; the socket owns the "live" label.
    if (next === 'fast') fast.start(h.snapshot, h.status);
    else slow.start(h.snapshot, (st, e) => {
      if (st === 'reconnecting' || st === 'offline') h.status(st, e);
      else if (st === 'live' && ws?.readyState === WebSocket.OPEN) h.status('live');
    });
  };
  const current = () => (mode === 'slow' ? slow : fast);
  const refetchSoon = () => {
    clearTimeout(debounce);
    debounce = window.setTimeout(() => void current().refresh(), 150);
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
    } catch {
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
      h.status('live');
      usePolling('slow');
      void slow.refresh(); // catch up on anything missed while disconnected
      clearInterval(pingTimer);
      pingTimer = window.setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send(PING); }, 25000);
    });
    socket.addEventListener('message', ev => {
      let msg: FeedEvent | null = null;
      try { msg = JSON.parse(String(ev.data)); } catch { refetchSoon(); return; }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') { refetchSoon(); return; }
      if (QUIET.has(msg.type)) return;
      if (/^(round|item|bar)\./.test(msg.type)) h.event(msg);
      else refetchSoon(); // legacy order.* / bar.opened / anything new: just refetch
    });
    socket.addEventListener('close', ev => {
      if (ws === socket) ws = null;
      clearInterval(pingTimer);
      if (!running) return;
      h.status('reconnecting');
      usePolling('fast');
      // 4001: the staff token behind the ticket expired. Polling will hit 401 and ask to sign in again.
      if (ev.code !== 4001) scheduleReconnect();
    });
  }

  const onVisible = () => {
    // Phones suspend sockets in the background; reconnect straight away when the page comes back.
    if (document.visibilityState === 'visible' && running && !ws) { retry = 0; clearTimeout(retryTimer); void connect(); }
  };
  const onOnline = () => { if (running) { void current().refresh(); onVisible(); } };

  return {
    start(handlers) {
      h = handlers;
      if (running) return;
      running = true;
      h.status('connecting');
      usePolling('fast'); // show data immediately, even before the socket opens
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('online', onOnline);
      void connect();
    },
    stop() {
      running = false;
      clearTimeout(retryTimer);
      clearTimeout(debounce);
      clearInterval(pingTimer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      fast.stop();
      slow.stop();
      mode = null;
      const s = ws;
      ws = null;
      s?.close(1000);
    },
    refresh: () => current().refresh(),
    lastOk: () => lastOkAt,
  };
}
