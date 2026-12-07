# Cloudflare deployment

GitHub remains the sole source of truth. The existing self-contained Worker is built by the original project pipeline. Cloudflare hosts the entire application and same-origin API; no GitHub Pages or separate database service is needed for the current version.

Existing Worker: `siekhshuk`. Production branch: `main`. Intended URL: https://siekhshuk.edenledom6.workers.dev/

Connect the existing Worker in Cloudflare > Settings > Builds > Connect, authorize GitHub for EdenLed6/siekhshuk, and select main.

Build settings:
- Root directory: /
- Build command: `npm ci && npm test && python -m unittest discover -s tests -p 'test_markdown_html.py' && npm run build && node scripts/deploy-cloudflare.mjs --dry-run`
- Deploy command: `node scripts/deploy-cloudflare.mjs`
- Production branch: main. Disable automatic preview deployments until separate preview deployment is implemented; the script targets production.
- Node 22 or newer; Python 3. The build environment supplies CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. Select a Cloudflare build token authorized to edit this Worker. Never put its value into GitHub files.

The deploy command uses the native Cloudflare API and Node standard APIs, uploads the already-built artifact, enables its workers.dev route, then checks the home page, project page, catalog and a deterministic API validation route. The CI dry-run verifies the same artifact without credentials or deployment.

The initial Worker is only a placeholder until Git authorization and the first successful production deployment. The deployment does not prove upstream prices are current or that all live price endpoints work; perform a live catalog and basket check separately. Monitor Worker CPU/subrequest limits with actual traffic before choosing any paid plan.

After the first collection, deploy smoke checks compare the exact refresh JSON and run ID against the build input, locally and over HTTP; the bootstrap build may lack a report. A matching report can still contain retained sources. Nightly verification logs HTTP status or exception type, stops on 401/403/429, and reports retained sources separately. A workflow-file push bootstraps collection only if no prior report exists; normal scheduled recovery remains separate. Never replay a rate-limited collector merely to verify deployment.
