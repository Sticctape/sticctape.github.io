// Stand-in for the owner's phone alerts (ntfy): keeps every alert instead of sending it anywhere.
// The API first hands an alert to the homelab to send (the fake creator passes those on to here, marked "home") and
// falls back to calling ntfy itself ("direct") when the homelab does not answer.
import { FakeServer, type FakeReply, type FakeRequest } from './server.ts';

export interface Alert { title: string; body: string; via: 'home' | 'direct'; priority?: string; tags?: string }

export class FakeNtfy extends FakeServer {
  readonly alerts: Alert[] = [];

  /** Every alert, title and text, joined: for a quick "did it mention X" check. */
  text(): string { return this.alerts.map(a => `${a.title}\n${a.body}`).join('\n'); }

  protected handle(req: FakeRequest): FakeReply {
    if (req.method === 'GET') return { json: this.alerts };
    let title = String(req.headers['title'] ?? req.headers['x-title'] ?? '');
    let body = req.body;
    // ntfy also takes JSON ({ topic, title, message }).
    if (body.startsWith('{')) {
      const j = req.json<{ title?: string; message?: string }>();
      title = j.title ?? title;
      body = j.message ?? body;
    }
    this.alerts.push({ title, body, via: 'direct', priority: req.headers['priority'] as string | undefined, tags: req.headers['tags'] as string | undefined });
    return { json: { id: `fake-${this.alerts.length}` } };
  }
}
