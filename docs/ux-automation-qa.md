# Automation baseline for the mobile UX preview

Read-only observations on 2026-12-26 around 17:50 Israel time. Production baseline [0a8ebe9](https://github.com/EdenLed6/siekhshuk/commit/0a8ebe9c7f30fd87ff3a6eb7818d00f88df1ce1a). No refresh, scheduled task, deployment, database operation or billing change was triggered.

## Production before the change

- [Scheduled refresh 51943321646](https://github.com/EdenLed6/siekhshuk/actions/runs/51943321646) published and verified. Weekly work was skipped with no pending sources. [Scheduled run 50704904751](https://github.com/EdenLed6/siekhshuk/actions/runs/50704904751) on December 21 actually ran both stages. Both verified publication and flagged partial coverage. December 25 runs [51748943862](https://github.com/EdenLed6/siekhshuk/actions/runs/51748943862) and [51775231637](https://github.com/EdenLed6/siekhshuk/actions/runs/51775231637) failed verification after publishing.
- Both public hosts returned HTTP 200 and the same parsed `/data/price-refresh-status.json` as main. Direct-only verification `51943321646-1` confirmed 43 of 44 books, including City Market 29. Shufersal 269 was retained. The direct retry queue was empty, so another local retry was ineligible. See [report lines 383-436](https://github.com/EdenLed6/siekhshuk/blob/0a8ebe9c7f30fd87ff3a6eb7818d00f88df1ce1a/dist/data/price-refresh-status.json#L383-L436) and `scripts/local_price_backup.py:45-50`. The directory, national and produce sources reported 7, 72 and 33 reviews. Two storefront sources remained paused for permission review. History used 63,269,987 of 268,435,456 bytes (report lines 10-43 and 451-488). This is a local history cap. Account billing and quota settings were outside this check.
- [Price monitor](https://github.com/EdenLed6/siekhshuk/actions/runs/51964800741) and [account check](https://github.com/EdenLed6/siekhshuk/actions/runs/51956324840) passed. On both public hosts anonymous health returned empty 204 and guest access returned only `enabled=true`, `signedIn=false` with HTTP 200. Both responses used no-store and set no cookie. This checks availability and guest isolation only (`.github/workflows/account-health.yml:23-35`).
- Windows Task Scheduler reported all four ChicShuk tasks Ready with last result 0 and zero missed runs. Price recovery at 13:35 confirmed publication of `c094810` after transient report mismatches. All 13 installed recovery scripts matched after line-ending normalization (`scripts/local_price_backup.py:28-30,153-168`).
- Check daily encrypted backups separately from the retention and warning jobs (`scripts/basket-status.ps1:12-16,69-72`). Record device-specific setup status privately.

## Local regression evidence

PowerShell, Python 3.12.14 and Node 24.24.0. Run from the repository root in a fresh shell. The first Python run was blocked by Windows sandbox restrictions on Git temporary clone tests. The same suite passed outside that restriction.

```powershell
& "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe" -B -X utf8 -m unittest discover -s tests -p 'test_*.py'
node --test tests/basket-backup.test.mjs tests/price-health.test.mjs tests/catalog-recovery.test.mjs tests/source-recovery.test.mjs tests/weekly-prices.test.mjs tests/local-offers.test.mjs tests/basket-status.powershell.mjs
node --test tests/regulated-shop.test.mjs tests/visual-review.test.mjs
node scripts/visual-rights.mjs
node scripts/catalog-visual-audit.mjs
$env:GITHUB_RUN_ID='51943321646'
$env:GITHUB_RUN_ATTEMPT='1'
node scripts/check-price-health.mjs --candidate
```

- 319 Python and 43 selected Node tests passed. Cases cover a concurrent code push, corrupt backup, supplier cooldown, missing weekly export, previously confirmed branch, withdrawal, restore without session material and stale publication (`tests/test_refresh_publication.py:113-167`, `tests/test_refresh_recovery.py:21-54`, `tests/test_weekly_watchdog.py:50-133`, `tests/test_local_book_guard.py:153-214`, `tests/weekly-prices.test.mjs:66-81`, `tests/basket-backup.test.mjs:44-69`, `tests/price-health.test.mjs:176-248`).
- 250 reviewed visuals and five photo credits verified. Audit scanned 39,810 SKUs, including 9,138 neutral fallbacks. No conflict surfaced. The candidate health check returned the expected partial warning, exit 0. Use the run ID and attempt from the checked report when repeating this check.

## Release gates

1. Check the actual PR job before merging. [Main CI](https://github.com/EdenLed6/siekhshuk/actions/runs/51942676588) took 417 seconds before extra browser checks. Keep `test-and-build` successful within 15 minutes and allow for queue time within the 20-minute local recovery wait (`.github/workflows/ci.yml:11-13`, `scripts/local_price_backup.py:124-134,245-251`). Preserve the browser shopping flow, build and Worker dry run. They also gate price publication, replay and weekly processing (`.github/workflows/nightly-prices.yml:176-195,229-236,270-275`).
2. After separate release approval, compare both public reports, guest endpoints, then watch the first scheduled daily and eligible weekly jobs. Require exact candidate publication and review retained, partial, paused and missing sources separately. Confirm Windows recovery either skipped for a documented reason or verified the expected revision. Never count a skipped weekly job as weekly evidence.
3. Check the next visual audit and first scheduled regulated-reference check on main. The latter is new in this branch. A separate read-only run of `node scripts/check-control.mjs` matched nine government tariff records (`.github/workflows/catalog-visual-audit.yml:3-5`, `.github/workflows/regulated-shop.yml:3-5`, `scripts/check-control.mjs:1-12`). No UI preview proves future scheduler execution.

## Integrated preview checks

`npm ci` installed two locked dependencies. `npm test` passed 590 application and automation tests before adding the browser matrix guard. `npm run build` produced 1,027 public assets. `node scripts/deploy-cloudflare.mjs --dry-run` passed the combined and split smoke checks. `node scripts/check-regional-delivery.mjs` reconstructed 1,242 branches in 291 shards, verified 20 areas and rejected stale data and obsolete revisions. No supplier refresh was requested.

Run `node tests/browser-shopping-flow.mjs` for the nightly shopper gate, `node tests/browser-atlas.mjs` for map identity, radius, delayed loading and invalidation, `node tests/browser-swaps.mjs` for milk consent, and `node tests/browser-comparison-ux.mjs` for partial, delivery and retry paths. Windows used `node --import ../../shopper-qa/local-browser.mjs` in place of `node` to select the locally installed Chrome and Playwright. The four cases per suite cover both languages at phone and desktop widths. Browser account and price responses were fixtures. An additional mobile run verified street tiles from OpenFreeMap. Actual OAuth, D1 and a physical device require separate preview evidence.

## Runtime protection

The first sequential PR run used over ten minutes of a fifteen-minute allowance before it reached the six remaining basket, catalog, comparison, map and notice suites. Four read-only browser groups run independently on the same revision. The existing test-and-build job always checks the aggregate browser result before checkout. Only success permits it to continue. The scheduled publication workflow and its browser command did not change. See `.github/workflows/ci.yml:10-69`, `scripts/local_price_backup.py:124-134` and `tests/workflow-safety.test.mjs`. The new regression failed against the serial workflow. `node --test tests/workflow-safety.test.mjs` then passed all seven checks.

Additional local integration probes used the built split Workers. Two synthetic sessions with an in-memory SQLite adapter each created and updated a basket, reloaded version 3 with the original quantity and swap choice, and could only list their own basket. The price service received no session credentials. A separate offline query at the Sarona reference point (5 km) returned zero unmodified Yotvata 1 L quotes, 96 Tnuva quotes for the approved replacement and HTTP 400 for the prohibited reverse option. No supplier was contacted. Snapshot coverage is not proof of stock.
