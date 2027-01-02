// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { loadEnv } from 'vite';

const env = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), '');
const apiBase = process.env.PUBLIC_API_BASE ?? env.PUBLIC_API_BASE ?? 'https://streeter.cc/api/v2';
// connect-src must allow the API. A relative base (e.g. /api/v2 with the local mock) is same-origin.
const apiOrigin = /^https?:\/\//.test(apiBase) ? new URL(apiBase).origin : null;
// The live bar queue opens a WebSocket to the same API host.
const wsOrigin = apiOrigin ? apiOrigin.replace(/^http/, 'ws') : null;

export default defineConfig({
  site: 'https://streeter.cc',
  output: 'static',
  markdown: { syntaxHighlight: false },
  trailingSlash: 'ignore',
  build: { format: 'directory', inlineStylesheets: 'never' },
  integrations: [
    sitemap({
      // Pages that need a sign-in and per-visitor pages stay out of search results.
      filter: page => !/\/(queue|orders|cocktail|stats|parties|print|next-bottle|bottles|featured|shopping|now-playing|options|create|find|review|kiosk|shelf|stock|stats\/receipt)\/?$/.test(page) && !page.includes('/tab/'),
    }),
  ],
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        // Cocktail photos come from Bar Assistant / the API, whose host may change.
        "img-src 'self' data: blob: https:",
        // cloudflareinsights.com: Cloudflare Web Analytics, which the edge injects into every page.
        `connect-src 'self'${apiOrigin ? ` ${apiOrigin} ${wsOrigin}` : ''} https://cloudflareinsights.com`,
        "font-src 'self'",
        "manifest-src 'self'",
        "media-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
      // The Web Analytics beacon script is injected by Cloudflare at the edge, so it can't be hashed.
      scriptDirective: {
        resources: ["'self'", 'https://static.cloudflareinsights.com'],
      },
    },
  },
});
