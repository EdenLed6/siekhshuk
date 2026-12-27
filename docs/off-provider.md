# Private Open Food Facts provider

This branch is for review. The public Worker has no reader, data, asset route, credential or activation switch for this database. A push to main is outside this review. Keep the [license release gates](off-licensing.md) closed. The review consent covers private use only.

## Reproduce the demonstration

Use Node 22.13+ or 24, Python 3.12+, an isolated Python environment with Pillow and a short private path outside the checkout, web root and public shares. Restrict it to the operator with an OS ACL. Never reuse it for real data. A loopback URL is accessible to other users of the computer. Close it after review.

```sh
npm ci
python -m pip install --only-binary=:all: Pillow==12.2.0
python -B scripts/off_provider.py demo --home ../off-demo
node scripts/preview.mjs --port 43139 --off-home ../off-demo
```

Open http://127.0.0.1:43139/ or /en/. Select an area. Try the exact query "Primor squeezed orange drink" or "מיץ פרימור תפוז סחוט". Compare with 7290001045688. Check the existing pack in details. Open the credit link, search for the code and inspect the JSON download. Try "Foco pure coconut water" and "פוקו משקה קוקוס טבעי". Check the confirmed local brand at 7290112330352 and the blocked brand at 7290110328764. These are deterministic exercises, including their invented names, quantities, approvals and images. They establish no external fact. The illustrations are from the local library. No human review is simulated in a real store.

## Real ingestion and decisions

Follow the [private audit](off-audit.md) and [weekly process](off-weekly.md). The official dump and filtered receipts stay private. Use a separate home. The initial import enables only the private quantity report. The weekly helper requires an attested main revision. For an isolated manual audit, set ROWS to the matched JSONL, DATE to source.date including offset and SHA to source["matches.jsonl"] from its verified receipt.

```sh
python -B scripts/off_provider.py sync --home ../off-review --rows "$ROWS" --source-date "$DATE" --checksum "$SHA"
python -B scripts/off_provider.py inspect --home ../off-review --code "$CODE" --field photo
python -B scripts/off_provider.py approve --home ../off-review --code "$CODE" --field photo --evidence "$FILE" --private-review
```

Use the original OFF code string. Never approve through a public endpoint. Review queue.json in priority order. Each candidate identifies its field, rule, fingerprint, source, proposed value and reason. Compare the actual SKU using the separate frozen local snapshot. A matching GTIN or pack alone grants nothing. Ineligible, conflicting, mixed or unclear values stay out. The quantity report is read-only. Submit any suspected local correction to independent catalog verification.

For a single front inspection the tool obtains the linked raw upload from the official AWS collection and the exact selected language and revision from the OFF image server. The raw image is never substituted. Use only individual requests for selected edits. Do not loop over the image server. For large-scale work restrict acquisition to AWS and keep missing edits pending. Cache filenames are SHA256 of the URL. Use the receipt to open both local files. Compare crop, visible text, language, complete pack, original image, uploader and notices. The bulk metadata may omit crop coordinates. Unresolved edits, missing notices, identification or rights block approval. A repeated inspection may reuse cached bytes. Receipt time is the local inspection time. Preserve the original download record privately.

Human approval uses a private JSON object. Include the current fingerprint, an opaque reference of 4 to 64 letters, digits, underscores or hyphens linking to independently checked evidence, and actual booleans for package, market, type, flavor, formulation, count, net, identity and rights. Set true only after verifying each property. Never use a copied approval template. Additional requirements follow.

- Brand requires readable_front and consumer_brand. Compare the front with independent evidence. No supplier, importer, manufacturer or guessed series.
- Photo requires readable_front, selected_crop, no_people, no_third_party_barrier, complete_pack and uploader_checked. Supply sha256 from the current inspection, license https://creativecommons.org/licenses/by-sa/3.0/ and accurate author, title and notices. If the rights cannot be captured faithfully, withhold.
- Aliases require equivalent_meaning, no_extra_claims, age_and_variant and independent_source. Check every member. A brand-free independent name also requires brand_free. A supplier name cannot authorize an alias. Names associated with a proposed brand require that approval and its active switch. Duplicate photos across different codes block release.
- Keep credentials and evidence outside the store. Do not include names of reviewers, customer information or private notes in evidence references. Human rejection always takes precedence.

## Removal and recovery

Commands affect only the local provider. Feature choices are master, photos, brands, aliases and quantity. Use on only after private authorization. Disable the quantity report before the next audit to stop generating it. Size checks remain mandatory. Stop the preview to withdraw the endpoint completely. Start ordinary preview without --off-home for the baseline.

```sh
python -B scripts/off_provider.py switch --home ../off-review --feature photos --to off --private-review
python -B scripts/off_provider.py switch --home ../off-review --feature master --to off
python -B scripts/off_provider.py reject --home ../off-review --code "$CODE" --field brand --reason wrong-role
python -B scripts/off_provider.py revoke --home ../off-review --code "$CODE" --field photo --image "$IMAGE_ID"
python -B scripts/off_provider.py revoke --home ../off-review --code "$CODE" --field sku --revision "$REV"
python -B scripts/off_provider.py revoke --home ../off-review --code "$CODE" --field sku
python -B scripts/off_provider.py rollback --home ../off-review --version "$VERSION" --private-review
```

Omit the revision to block future revisions too. A changed approval, removal, file, source, rule or expiry can make rollback impossible. In that case use native mode. Expiry is 14 days from the dated source. The pointer switches only after verifying the staged release. A transient failure before activation leaves a valid unchanged snapshot available. Unsafe or changed inputs hide the provider. Locks use a sibling .off-lock directory. Only remove an abandoned empty lock once no writer is running.

Responses require loopback, current digests and explicit version for data. No CDN is configured. Removed entries are excluded from the next active database, search and credits. Ineligible versions are inaccessible. Revocation purges affected releases and recorded images, preserving shared originals still under review. Inspect orphaned files after interrupted downloads and dispose of private backups according to the removal request. Existing tabs check on visibility and periodically, so refresh for immediate confirmation. Offline events clear the overlay. No server can recall an already downloaded export, screenshot or offline copy.

## Checks

Run npm test, Python unittest discovery, python -B scripts/off_integrity.py, npm run build, node scripts/check-regional-delivery.mjs and node scripts/deploy-cloudflare.mjs --dry-run. The integrity test hashes data, server and search modules, freezes an input and traps Python write attempts. Its Node snapshot subprocess has read permissions only. Use node tests/browser-off-shop.mjs --off-home ../off-demo and node tests/browser-off-credits.mjs with the repository CI browser tooling. The tests require no real OFF customer-facing data. No scheduled job, external submission, update of live catalog entries or publishing is needed for review.
