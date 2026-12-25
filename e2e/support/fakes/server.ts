// A tiny HTTP server on a free local port, the base of every stand-in service. Nothing here leaves 127.0.0.1.
import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FakeRequest {
  method: string;
  /** Path without the query string. */
  path: string;
  query: URLSearchParams;
  headers: http.IncomingHttpHeaders;
  body: string;
  /** The body as JSON, or {} when it is empty or not JSON. */
  json<T = Record<string, unknown>>(): T;
}

export interface FakeReply {
  status?: number;
  /** Sent as JSON unless `raw` is given. */
  json?: unknown;
  raw?: Buffer | string;
  type?: string;
  headers?: Record<string, string>;
}

export abstract class FakeServer {
  /** http://127.0.0.1:<port>, set by start(). */
  url = '';
  /**
   * true: every connection is dropped. The local runtime turns that into a 500, so the API sees an error answer, much
   * like the one Cloudflare gives when the home server is off. It never sees a fetch that fails outright.
   */
  down = false;
  /** Every request that arrived, oldest first. */
  readonly requests: FakeRequest[] = [];
  private server: http.Server | null = null;

  /** Answer one request. Return nothing for a 404. */
  protected abstract handle(req: FakeRequest): Promise<FakeReply | void> | FakeReply | void;

  async start(): Promise<this> {
    const server = http.createServer(async (raw, res) => {
      if (this.down) { raw.socket.destroy(); return; }
      const chunks: Buffer[] = [];
      for await (const c of raw) chunks.push(c as Buffer);
      const url = new URL(raw.url ?? '/', 'http://fake');
      const body = Buffer.concat(chunks).toString('utf8');
      const req: FakeRequest = {
        method: raw.method ?? 'GET', path: url.pathname, query: url.searchParams, headers: raw.headers, body,
        json: <T>() => { try { return JSON.parse(body || '{}') as T; } catch { return {} as T; } },
      };
      this.requests.push(req);
      let reply: FakeReply | void;
      try {
        reply = await this.handle(req);
      } catch (err) {
        reply = { status: 500, json: { fake_error: String(err) } };
      }
      if (this.down) { raw.socket.destroy(); return; }
      const out = reply ?? { status: 404, json: { message: 'Not found' } };
      const payload = out.raw ?? (out.json === undefined ? '' : JSON.stringify(out.json));
      res.writeHead(out.status ?? 200, { 'Content-Type': out.type ?? 'application/json', ...out.headers });
      res.end(payload);
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    this.server = server;
    this.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return this;
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server) return;
    server.closeAllConnections();
    await new Promise<void>(done => server.close(() => done()));
  }
}

export const sleep = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
