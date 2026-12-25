# Named saved baskets

Guests keep a local basket. Creating or opening a saved basket immediately activates it, even when empty. Edit changes only the name, description and tag. Changes from the catalog and basket use serialized versioned updates. The device retains the current selection, quantities and pending sync state across reloads. A conflict preserves local edits as a temporary copy when requested. Compare again leaves the active basket intact. Signing out detaches the local copy from the account.

## Account setup

The Worker account endpoint is disabled until all settings are present for an approved HTTPS origin. Development previews and ordinary CI do not require those settings.

Keep the existing production `SAVED_BASKETS_ORIGIN` binding. Only this binding also admits `https://chicshuk.net` in `server/public-origins.mjs`. Register both exact callback URLs on the same production web client. Each sign-in uses its own origin for both Google requests. Never accept cross-origin writes or share host cookies. The same Google account uses the same D1 baskets after a fresh sign-in. Guest carts and installed apps stay on their original origin.

- Register a Google web OAuth client for the approved site. Add `<approved-origin>/api/saved-baskets/auth/callback` as its exact redirect URI and complete the consent screen. The code requests only `openid`.
- Use a free-tier D1 database bound as `SAVED_BASKETS_DB`. Apply `migrations/saved-baskets/0001.sql` once for a fresh database, then `0002.sql` once before deploying the metadata API. Existing databases with the first migration need only the second. Check `PRAGMA table_info(saved_baskets)` before and after.
- Configure `SAVED_BASKETS_ORIGIN` with the exact HTTPS origin and `GOOGLE_CLIENT_ID` with the client ID. Store `GOOGLE_CLIENT_SECRET` as a Worker secret. Keep credentials out of Git and build logs.
- Before attaching bindings, confirm the deployment upload preserves the approved D1, origin, client ID and secret bindings across builds. The existing upload script is still responsible for deploying the production Worker.
- Before activation, review both privacy notices, retention and deletion practices, request logging, and account route abuse limits. Run the real Google flow on an approved staging origin with two accounts and multiple browser contexts. Check guest basket preservation, signing out, deletion, and settings across a new staging build.

## Data handling

Only a digest of the Google subject identifies the account. No name, email address, address, comparison results, prices, Google credential or Google token is saved. Session tokens are opaque in Secure HttpOnly cookies. The database keeps session digests and absolute seven-day expiries. Pending OAuth flows hold state digests, nonces and PKCE verifiers for up to ten minutes. Expired entries are removed during the next sign-in start. Deleting the ChicShuk account deletes its saved baskets and revokes its sessions.

The account API sends no-store responses. The active guest basket stays local after sign-out or account deletion. A saved basket is owned by one account. Editing or deleting requires the current version to avoid discarding another device's edit.

Local test command: `node --test tests/saved-baskets.test.mjs` on Node 22.13 or newer.

[Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [Cloudflare D1 Worker binding](https://developers.cloudflare.com/d1/worker-api/d1-database/) · [Cloudflare Worker upload settings](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/)
