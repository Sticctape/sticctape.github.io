// Sends www.streeter.cc to streeter.cc and keeps the page and everything after it, so an old link still lands where it should.
export default {
  fetch(request: Request): Response {
    const url = new URL(request.url);
    url.protocol = 'https:';
    url.hostname = 'streeter.cc';
    url.port = '';
    return new Response(null, {
      status: 301,
      // Browsers keep a 301 for good unless told otherwise. An hour leaves room to change this later.
      headers: { Location: url.href, 'Cache-Control': 'public, max-age=3600' },
    });
  },
};
