// Stands in for the streeter-api Worker in share-worker.test.ts. It answers with amounts and a method on purpose
// (the real public view never does), so the test can prove they don't reach a preview.
const photo = (slug: string) => `/api/v2/photos/${slug}/101-0000beef`;
const spec = { instructions: 'Shake hard.', garnish: 'Lime wheel', method: 'Shake', ingredients: [{ name: 'Rye', amount: 1.75, units: 'oz' }, { name: 'Lime Juice', amount: 0.75, units: 'oz' }] };
const DRINKS: Record<string, object> = {
  emoji: { slug: 'emoji', name: 'Emoji', description: '\u{1F378}'.repeat(110), image: null, ...spec }, // the 200 character cut falls inside one
  'final-ward': { slug: 'final-ward', name: 'Final Ward', description: null, image: photo('final-ward'), ...spec },
  'no-photo': { slug: 'no-photo', name: 'No Photo', description: 'A quiet one.', image: null, ...spec },
  'bad-photo': { slug: 'bad-photo', name: 'Bad Photo', description: 'x', image: 'https://bar-api.streeter.cc/uploads/a.jpg', ...spec },
  nasty: { slug: 'nasty', name: '"><script>alert(1)</script> Rock &amp; Rye', description: '" onload="x\n</title><b>', image: photo('nasty'), ...spec },
};
let calls: { path: string; auth: string | null; cookie: string | null }[] = [];

export default {
  async fetch(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname === '/calls') {
      const out = calls;
      calls = [];
      return Response.json(out);
    }
    calls.push({ path: pathname, auth: req.headers.get('Authorization'), cookie: req.headers.get('Cookie') });
    const slug = pathname.replace('/api/v2/cocktails/', '');
    if (slug === 'api-down') return Response.json({ error: 'Bar data temporarily unavailable' }, { status: 502 });
    if (slug === 'garbage') return new Response('<html>not json</html>');
    if (slug === 'slow') {
      await new Promise(done => { setTimeout(done, 4000); });
      return Response.json({ ...DRINKS['final-ward'], slug: 'slow', name: 'Slow One' });
    }
    if (slug === 'stuck') await new Promise(done => { setTimeout(done, 30_000); });
    const drink = DRINKS[slug];
    return drink ? Response.json(drink) : Response.json({ error: 'Not found' }, { status: 404 });
  },
};
