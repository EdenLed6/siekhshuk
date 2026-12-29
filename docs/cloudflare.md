# Cloudflare deployment

GitHub remains the source of truth. One build generates a storefront, a private price service and a combined rollback bundle. The two deployment units have independent content hashes. The storefront owns Google, D1, cookies and saved baskets. Its PRICES binding forwards public data and comparison requests to siekhshuk-prices without account credentials. That service receives no account bindings. It contains the price snapshot, public catalog, directory and comparison code together. This separates publication without adding a database or moving historical archives.

The production build account must be able to read script settings, manage both Workers and disable the private service subdomain and previews. No billing changes are needed. Deployment refuses an existing price service with an unknown ownership tag or enabled subdomain. It checks the private service before attaching it to the site. Existing site tags and account bindings are preserved. A price-only change leaves the public Worker untouched if its hash matches. Product-family validation changes can affect both bundles. The connected build still runs for each push.

Run `node scripts/check-regional-delivery.mjs` after building. The same revision covers the branch directory, report and grouped bundles. The browser requests a single batch of up to 32 regional groups. It refetches the directory once on a 409. Older clients keep both legacy formats. A stale report still blocks every saved offer route.

The dry run exercises both layouts and enforces the 64 MiB limit per selected upload before any publish. An oversized combined artifact prevents combined rollback. In that case revert the affected code or assets on current main, retain the latest verified data and use a validated split build.

For a combined rollback from a verified main revision, set `CHICSHUK_COMBINED_WORKER=1` for both the dry run and deployment and verify the exact refresh report and regional revision. The private service remains disconnected. Unset the flag for the next reviewed split deployment. Never restore an older price snapshot to fix a site issue.

Existing Worker: `siekhshuk`. Production branch: `main`. Intended URL: https://siekhshuk.edenledom6.workers.dev/

Connect the existing Worker in Cloudflare > Settings > Builds > Connect, authorize GitHub for EdenLed6/siekhshuk, and select main.

Build settings:
- Root directory: /
- Build command: `npm ci && npm test && python -m unittest discover -s tests -p 'test_markdown_html.py' && npm run build && node scripts/deploy-cloudflare.mjs --dry-run`
- Deploy command: `node scripts/deploy-cloudflare.mjs`
- Production branch: main. Disable automatic preview deployments until separate preview deployment is implemented; the script targets production.
- Node 22 or newer; Python 3. The build environment supplies CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. Select a Cloudflare build token authorized to edit this Worker. Never put its value into GitHub files.

The deploy command uses the Cloudflare API and Node standard APIs to upload changed bundles, then checks the public storefront, catalog, refresh report and regional revision. The CI dry-run verifies both layouts without credentials or deployment.

The initial Worker is only a placeholder until Git authorization and the first successful production deployment. The deployment does not prove upstream prices are current or that all live price endpoints work; perform a live catalog and basket check separately. Monitor Worker CPU/subrequest limits with actual traffic before choosing any paid plan.

Same-day recovery can change the report under the original Actions run ID. Deployment and nightly verification use a report content digest in the query and still compare the entire JSON. The deployment checks both chicshuk.net and the workers.dev origin for the built report and regional revision before running storefront checks. Bootstrap still requires the regional revision if no report exists. Allow up to eight attempts with increasing backoff capped at 12 seconds and a two-minute overall deadline. Redirects, access denials and rate limits stop deployment verification immediately.

If verification times out, compare the latest main report, including verifiedAt and retained branches, and the regional revision on both hosts against the same build. The regional digest includes gzip bytes, so use the same build platform. A matching report can still contain retained sources. Nightly verification reports retained sources separately. A workflow-file push bootstraps collection only if no prior report exists. Never replay a rate-limited collector merely to verify deployment.
