# Private OFF catalog audit

This is a read-only preparation step. No row is an approval, including `review_first`.
Only an authorized operator may obtain a worldwide release. The local input mode has no
network calls. Keep the scratch directory private, outside the repository and public files,
on local storage with access limited to the operator. Never attach it to CI or a public PR.
Use a read-only checkout of the exact successful catalog revision, no production credentials,
no customer data and a separate directory per staged run. The example paths assume that
`../private-off` already exists with suitable permissions.

## Inputs

```sh
node scripts/off-snapshot.mjs > ../private-off/core.json
python scripts/off_audit.py --core ../private-off/core.json --input ../private-off/source.jsonl --out ../private-off/stage --commit "$(git rev-parse HEAD)" --version reviewed-snapshot --sha256 "$EXPECTED_SHA256"
```

Record the actual source revision/date instead of the example version and supply its
independently obtained SHA-256. UTF-8 JSONL, gzipped JSONL and local Parquet are supported.
Without a verified complete source the numbers apply only to the supplied file. Truncated
streams, malformed rows and a changed input abort the run. Missing records in a partial
source do not establish withdrawals. Never activate such a file.

After separate authorization for the applicable terms and retrieval, use a private worker
with Python 3.11+ and PyArrow (tested with 27.0.0). Do not run the following command
in a public workflow.

```sh
python scripts/off_audit_world.py --authorized-download --core ../private-off/core.json --out ../private-off/stage --commit "$(git rev-parse HEAD)"
```

This selects `food.parquet` from the [OFF publisher](https://huggingface.co/datasets/openfoodfacts/product-database).
It resolves the revision before reading the file listing. The only identifiers sent are
the publisher's file revision, file name and byte offsets. No catalog, match list, customer
data or searches are sent. The Download flag marks prior authorization, never acceptance of terms.

Interleaved Parquet bytes are streamed through memory to verify the publisher's SHA-256.
PyArrow decodes only code, multilingual names, brands, quantity, revision, modification time
and image metadata. Projection preserves only main, Hebrew and English names, front selectors
and referenced image identifiers, technical metadata and credit fields. Front crops or authors
missing from a release remain unknown. A front selector is not evidence of a usable photograph.
Unselected images yield only a presence flag. No raw dump, other product attributes or images
are written by the audit.

Both HTTP redirects and final URLs are restricted to HTTPS publisher/CDN hosts. Each bounded
request uses a descriptive User-Agent. Transient failures get at most two retries. Rate limits
and server-requested pauses stop the run. Byte windows are normally 64 MiB, with at most
three retained plus a bounded footer, parser buffers and metadata. A new release requires one
worldwide scan and a second read of its footer. An unchanged release with the same core,
revision, rules and audit switch reuses matching outputs only after checking both file hashes.
An altered snapshot or ruleset forces a new scan. There is no trusted per-item change feed in
this mode. Image caching and per-field approvals are handled separately. A refresh failure
never updates the active provider and must not become a price workflow dependency.

## Reports

- `core.json` is a temporary selection of existing catalog facts for validation. It includes
  the clean original source field and the independent brand resolver's safety gate separately.
- `matches.jsonl` contains only projected OFF fields. SKU joins are done in memory.
- `summary.json` records revision, checksums, denominators, departments, the 11 dedicated
  food departments and the overlapping featured subset. Ineligible identifier, duplicate
  comparison key and absence from the supplied input are separate outcomes.
- `quantity.jsonl` holds only the local ID, source product link, revision, rule version and
  classification. Follow the ID in the frozen core and the link's code in the matching OFF
  snapshot. Keep both references private. Neither quantity is written back. Pass
  `--no-quantity` to omit the report in a fresh directory. Identity checks still apply.
- Use the approved provider process only after checking the staged result and its checksums.
  Never deploy these private outputs or infer consent or packaging rights from this procedure.

Original codes stay strings. Valid lengths are 8, 12, 13 and 14 digits including an intact
GS1 modulo-10 check digit. Left padding to 14 digits is for comparison only. Reject duplicate
keys, local and regional circulation, coupons, variable-measure indicators and reviewed,
weighed or identity-conflicted rows. See the [GS1 General Specifications](https://www.gs1.org/docs/barcodes/GS1_General_Specifications.pdf).
No country requirement or 729 restriction is used.

`quantity-v1` parses explicit mass, volume or count as decimals. Equal numeric amounts
in the same unit are exact. Same-dimension equivalents in other units are convertible.
Missing detail includes an item sold as one unit with a proposed mass or volume. An
ambiguous unit or a title-only multipack stays unresolved. Conflicts are incompatible
dimensions, different multipack counts and unequal numeric amounts. Serving, drained,
prepared, concentrate and mixed descriptions never imply a comparable net amount.
Do not use this report to change pack data, prices, eligibility, comparisons or baskets.
Route any possible local correction to the independent verification process.

## Verification

```sh
python -m unittest discover -s tests -p 'test_off_audit.py'
```

The tests cover identifier collisions, independent source allowlisting, quantity ambiguity,
frozen core hashes, synthetic byte windows, failed transfers and cache integrity. They do
not certify remote availability, legal rights or successful installation of a weekly scheduler.
