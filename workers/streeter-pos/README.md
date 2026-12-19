# streeter-pos Worker

Serves `https://streeter.cc/api/*`: login, the friend order queue (KV), and a read-only proxy to Bar Assistant.
Until this commit the code only existed in the Cloudflare dashboard.

## Deploy

1. Install Node.js 20+.
2. From this folder: `npx wrangler login`
3. Set secrets (each command prompts for the value):

   ```bash
   npx wrangler secret put JWT_SECRET          # same value as the inventory Worker
   npx wrangler secret put OWNER_PASSWORD
   npx wrangler secret put STAFF_PASSWORD
   npx wrangler secret put CUSTOMER_PASSWORD
   npx wrangler secret put BAR_ASSISTANT_TOKEN # only if rotating it
   ```

   Generate `JWT_SECRET` with `openssl rand -base64 48`.
4. Check `routes` in `wrangler.toml` matches the dashboard, then `npx wrangler deploy`.
5. Delete the old `STAFF_API_TOKEN` secret once both Workers are on the new code: `npx wrangler secret delete STAFF_API_TOKEN`.

Deploying invalidates every existing login token, so everyone signs in again once.
