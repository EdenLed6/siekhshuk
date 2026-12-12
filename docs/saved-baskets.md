# Named saved baskets

The guest basket stays in local browser storage. Open Manage baskets to create an empty basket or save a named copy of the active basket. Edit a saved basket to rename it, add products, change quantities, or remove lines. Compare again uses the saved quantities and leaves the active basket intact. Open basket asks before replacing a different active basket. My account handles signing in, signing out, and account deletion. Google sign-in returns to the page where it started.

## Account setup

The Worker account endpoint is disabled until all settings are present for the exact HTTPS origin. Main, development preview, and ordinary CI do not require those settings.

- Register a Google web OAuth client for the approved site. Add `<approved-origin>/api/saved-baskets/auth/callback` as its exact redirect URI and complete the consent screen. The code requests only `openid`.
- Use a D1 database under an approved free-tier account and apply `migrations/saved-baskets/0001.sql` once with the migration tooling selected for that database. Bind it as `SAVED_BASKETS_DB`.
- Configure `SAVED_BASKETS_ORIGIN` with the exact HTTPS origin and `GOOGLE_CLIENT_ID` with the client ID. Store `GOOGLE_CLIENT_SECRET` as a Worker secret. Keep credentials out of Git and build logs.
- Before attaching bindings, confirm the deployment upload preserves the approved D1, origin, client ID and secret bindings across builds. The existing upload script is still responsible for deploying the production Worker.
- Before activation, review both privacy notices, retention and deletion practices, request logging, and account route abuse limits. Run the real Google flow on an approved staging origin with two accounts and multiple browser contexts. Check guest basket preservation, signing out, deletion, and settings across a new staging build.

## Data handling

Only a digest of the Google subject identifies the account. No name, email address, address, comparison results, prices, Google credential or Google token is saved. Session tokens are opaque in Secure HttpOnly cookies. The database keeps session digests and absolute seven-day expiries. Pending OAuth flows hold state digests, nonces and PKCE verifiers for up to ten minutes. Expired entries are removed during the next sign-in start. Deleting the ChicShuk account deletes its saved baskets and revokes its sessions.

The account API sends no-store responses. The active guest basket stays local after sign-out or account deletion. A saved basket is owned by one account. Editing or deleting requires the current version to avoid discarding another device's edit.

Local test command: `node --test tests/saved-baskets.test.mjs` on Node 22.13 or newer.

[Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [Cloudflare D1 Worker binding](https://developers.cloudflare.com/d1/worker-api/d1-database/) · [Cloudflare Worker upload settings](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/)
