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

/** live: the socket is open. polling: no socket, but the 5 s poll is getting answers. */
export type FeedStatus = 'connecting' | 'live' | 'polling' | 'reconnecting' | 'offline';
export type FeedEvent = QueueEventV2 | { type: string; [k: string]: unknown };

export interface FeedHandlers {
  /** A fresh snapshot. `requestedAt` is when its fetch started (performance.now()), so the page can tell
   * whether live events it applied since are missing from it. */
  snapshot: (s: QueueV2, requestedAt: number) => void;
  /** A live event. The page applies it, or calls refresh() if it can't. */
  event: (e: FeedEvent) => void;
  status: (s: FeedStatus, error?: unknown) => void;
}

export interface QueueFeed {
  start(handlers: FeedHandlers): void;
  stop(): void;
  /** Ask for fresh data now, e.g. after a conflict or an event the page couldn't apply. Joins a fetch already
   * in flight. */
  refresh(): Promise<void>;
  /** Fresh data that is certainly newer than a change just made: waits for any fetch in flight (it may have left
   * before the change), then fetches again. */
  refreshNow(): Promise<void>;
  /** When the last good snapshot arrived (ms), for the "last updated" line while reconnecting. */
  lastOk(): number;
}

type Snap = (s: QueueV2, requestedAt: number) => void;

interface Poller {
  start(snap: Snap, status: (s: FeedStatus, e?: unknown) => void): void;
  stop(): void;
  refresh(): Promise<void>;
  refreshNow(): Promise<void>;
}

let lastOkAt = 0;

function createPoller(intervalMs: number): Poller {
  let timer: number | undefined;
  let running = false;
  /** Bumped on every start / stop: a loop from an earlier start sees a newer generation and quits, so a quick
   * stop + start while a fetch is in flight can never leave two loops running. */
  let gen = 0;
  let failures = 0;
  let snap: Snap = () => {};
  let status: (s: FeedStatus, e?: unknown) => void = () => {};
  let inflight: Promise<void> | null = null;

  const fetchOnce = () => {
    if (inflight) return inflight;
    const requestedAt = performance.now();
    inflight = fetchQueueV2()
      .then(s => {
        failures = 0;
        lastOkAt = Date.now();
        status('polling');
        snap(s, requestedAt);
      })
      .catch(err => {
        failures++;
        status(failures > 2 ? 'offline' : 'reconnecting', err);
      })
      .finally(() => { inflight = null; });
    return inflight;
  };

  const fetchFresh = async () => {
    // Started before the change we need to see: let it land, then ask again.
    if (inflight) await inflight.catch(() => {});
    return fetchOnce();
  };

  const loop = async (mine: number) => {
    if (!running || mine !== gen) return;
    if (document.visibilityState === 'visible') await fetchOnce();
    if (!running || mine !== gen) return;
    // Back off gently while the API is unreachable (max 30 s).
    const wait = failures ? Math.min(30000, intervalMs * 2 ** Math.min(failures, 3)) : intervalMs;
    clearTimeout(timer);
    timer = window.setTimeout(() => void loop(mine), wait);
  };
  const onVisible = () => { if (document.visibilityState === 'visible' && running) void fetchOnce(); };

  return {
    start(s, st) {
      snap = s;
      status = st;
      if (running) return;
      running = true;
      document.addEventListener('visibilitychange', onVisible);
      void loop(++gen);
    },
    stop() {
      running = false;
      gen++;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    },
    refresh: fetchOnce,
    refreshNow: fetchFresh,
  };
}

const PING = '{"type":"ping"}';
const PING_MS = 25000;
/** No pong (or any other message) this long after a ping: the socket is dead even if it still says OPEN. */
const PONG_MS = 10000;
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
  /** Set while a ticket is being fetched / a socket is being opened, so online + visibilitychange + the retry
   * timer firing together cannot open two sockets. */
  let connecting: Promise<void> | null = null;
  let running = false;
  let retry = 0;
  let retryTimer: number | undefined;
  let debounce: number | undefined;
  let mode: 'fast' | 'slow' | null = null;
  let h: FeedHandlers = { snapshot: () => {}, event: () => {}, status: () => {} };
  /** Ping the current socket now and drop it if nothing comes back (set while a socket is open). */
  let probe: (() => void) | null = null;
  const socketOpen = () => ws?.readyState === WebSocket.OPEN;

  const usePolling = (next: 'fast' | 'slow') => {
    if (mode === next) return;
    (next === 'fast' ? slow : fast).stop();
    mode = next;
    // The socket owns the "live" label: polling only reports "polling" (no socket) or trouble.
    const status = (st: FeedStatus, e?: unknown) => {
      if (st === 'polling') h.status(socketOpen() ? 'live' : 'polling');
      else h.status(st, e);
    };
    if (next === 'fast') fast.start(h.snapshot, status);
    else slow.start(h.snapshot, status);
  };
  const current = () => (mode === 'slow' ? slow : fast);
  const refetchSoon = () => {
    clearTimeout(debounce);
    debounce = window.setTimeout(() => void current().refresh(), 150);
  };

  const scheduleReconnect = () => {
    if (!running) return;
    clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => void connect(), Math.min(60000, 2000 * 2 ** retry++));
  };

  function connect(): Promise<void> {
    if (!running || ws) return Promise.resolve();
    connecting ??= open().finally(() => { connecting = null; });
    return connecting;
  }

  async function open() {
    clearTimeout(retryTimer);
    let ticket: string;
    try {
      ticket = (await getQueueTicket()).ticket;
    } catch {
      // 401 is handled by api() (session cleared); anything else means no realtime: keep polling.
      usePolling('fast');
      scheduleReconnect();
      return;
    }
    if (!running || ws) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(socketUrl(ticket));
    } catch {
      usePolling('fast');
      scheduleReconnect();
      return;
    }
    ws = socket;
    let pingTimer: number | undefined; // one per socket, so a stale socket can never stop the new one's pings
    let pongTimer: number | undefined;
    let lastMsgAt = Date.now();
    let ended = false;
    const end = (code?: number) => {
      if (ended) return;
      ended = true;
      clearInterval(pingTimer);
      clearTimeout(pongTimer);
      if (ws !== socket) return; // an old socket: the current one carries on
      ws = null;
      probe = null;
      if (!running) return;
      h.status('reconnecting');
      usePolling('fast');
      void fast.refresh(); // turns the label into "polling" as soon as an answer comes back
      // 4001: the staff token behind the ticket expired. Polling will hit 401 and ask to sign in again.
      if (code !== 4001) scheduleReconnect();
    };
    socket.addEventListener('open', () => {
      if (ws !== socket || !running) { socket.close(1000); return; }
      retry = 0;
      h.status('live');
      usePolling('slow');
      void slow.refresh(); // catch up on anything missed while disconnected
      // Ping, and expect an answer (the hub answers every ping with a pong) within PONG_MS. A phone that slept or
      // changed networks can keep a socket that says OPEN but is dead: drop it and reconnect, never show it as Live.
      const ping = () => {
        if (ended) return;
        if (socket.readyState !== WebSocket.OPEN) { dead(); return; }
        const sentAt = Date.now();
        try { socket.send(PING); } catch { dead(); return; }
        clearTimeout(pongTimer);
        pongTimer = window.setTimeout(() => { if (lastMsgAt < sentAt) dead(); }, PONG_MS);
      };
      probe = () => {
        if (Date.now() - lastMsgAt > PING_MS + PONG_MS) dead();
        else ping();
      };
      pingTimer = window.setInterval(ping, PING_MS);
    });
    const dead = () => {
      end(); // the normal reconnect path: "reconnecting", fast polling, a new ticket and socket
      try { socket.close(4000, 'stale'); } catch { /* already closing */ }
    };
    socket.addEventListener('message', ev => {
      if (ws !== socket) return;
      lastMsgAt = Date.now();
      let msg: FeedEvent | null = null;
      try { msg = JSON.parse(String(ev.data)); } catch { refetchSoon(); return; }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') { refetchSoon(); return; }
      if (QUIET.has(msg.type)) return;
      if (/^(round|item|bar)\./.test(msg.type)) h.event(msg);
      else refetchSoon(); // legacy order.* / bar.opened / anything new: just refetch
    });
    socket.addEventListener('error', () => {
      // A close event follows an error; but if the socket never got going, don't wait on it.
      if (socket.readyState === WebSocket.CLOSED) end();
    });
    socket.addEventListener('close', ev => end(ev.code));
  }

  const onVisible = () => {
    if (document.visibilityState !== 'visible' || !running) return;
    // Phones suspend sockets in the background; reconnect straight away when the page comes back.
    if (!ws && !connecting) { retry = 0; void connect(); return; }
    // A socket that survived the background may be dead: check it now rather than at the next ping.
    if (ws && ws.readyState === WebSocket.OPEN) probe?.();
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
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      fast.stop();
      slow.stop();
      mode = null;
      probe = null;
      const s = ws;
      ws = null;
      s?.close(1000); // its close handler sees ws !== socket and only clears its ping timer
    },
    refresh: () => current().refresh(),
    refreshNow: () => current().refreshNow(),
    lastOk: () => lastOkAt,
  };
}
