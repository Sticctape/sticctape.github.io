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
   npx wrangler secret put FRIEND_PASSWORD     # close friends: order + full specs
   npx wrangler secret put CUSTOMER_PASSWORD   # party/QR guests: order only
   npx wrangler secret put BAR_ASSISTANT_TOKEN # only if rotating it
   ```

   Generate `JWT_SECRET` with `openssl rand -base64 48`.
4. Check `routes` in `wrangler.toml` matches the dashboard, then `npx wrangler deploy`.
5. In `cf-inventory-api/`: set the same `JWT_SECRET`, apply the migration with
   `npx wrangler d1 migrations apply streetersdistillery_inventory --remote`, then `npx wrangler deploy`.
6. Clean up old secrets/vars: `STAFF_API_TOKEN` on both Workers; `JWT_AUD`, `JWT_ISS`, `ALLOW_HEADER_DEV` on inventory.
   The Discord secrets and `ORDER_API_KEY` on streeter-pos are unused by this code.

To log out everyone with one role (e.g. the party password leaked), change that password and set
`CUSTOMER_TOKEN_VERSION` (or `FRIEND_`, `STAFF_`, `OWNER_`) to a new value. Owner/staff versions must
match on both Workers.

Deploying invalidates every existing login token, so everyone signs in again once.
