# Weekly OFF checks and private refresh

The public job in `.github/workflows/off-provider.yml` runs offline regression tests
on Sundays at 19:23 UTC or by manual dispatch. It uses synthetic inputs, a read-only
checkout token with persistence disabled, and no private cache, images, secrets, artifact
upload or deployment. It has no dependency on price, catalog or storefront jobs. A green
result there verifies the software only. It cannot certify a new dataset.

## Private operator command

Keep an isolated read-only clean checkout of current main on a trusted local machine.
Use a dedicated local OS account or private workspace with restrictive ACLs, no secrets,
no sync to a public folder, and no private paths under the checkout. Use Python 3.11+,
PyArrow, Node.js 22, Git and Pillow for approved image rendering. See
[the input contract](off-audit.md) for transfer size, data source and checks.
Use an empty directory for the first real run or a prior real provider home.
Leave the demo directory separate.

After the operator has accepted the applicable terms and authorized downloads, the
following command can run from a local scheduler once a week after the native
catalog refresh and main CI succeed. No private scheduler is installed or activated here.

```sh
python -B scripts/off_weekly.py --home ../private-off --authorized-download
```

The command refuses a CI runner. It checks GitHub's public main reference and most
recent push validation in `ci.yml` for the exact SHA without credentials. A dirty checkout,
outdated branch, failed or pending validation, quota error or API outage stops the run.
Use a dedicated environment with trusted executables and libraries. Avoid debug tracing.
The runner removes unrelated environment variables before starting its children.

The operator needs an exclusive writable parent for the following local paths.

- `private-off.off-lock` serializes changes to the review home. If a process is killed,
  confirm that no writer remains and verify the last sealed version before clearing a
  stranded lock. Do not automatically override locks.
- `private-off.off-cache` stores provider matches, a checksum receipt
  and the private quantity report when enabled. Treat the cache as confidential.
  Separate audit modes prevent an older report becoming current after disablement.
  The first sync uses the provider default of private quantity checks on with display
  off. Later syncs honor the existing quantity switch independently.
- A temporary sibling receives the minimal native snapshot and a staged provider
  release. The full worldwide export is streamed and checksum-verified. An unchanged
  receipt, local snapshot, commit, rules, audit mode and output checksums allow local
  reuse. A changed dataset requires a new validated scan for deletions and collisions.
  Local eligibility and approval fingerprints are recomputed, with only still-valid
  decisions and already reviewed local images eligible for reuse. A weekly run grants
  no approvals and downloads no product images.
- `private-off` holds the operator policy, review queue, provider source and sealed
  versions. The runner checks main, CI, checkout, snapshot and policy again before
  switching `active.json` atomically. A failed file replacement restores prior working
  files. After power loss verify the receipt, policy and sealed version before another
  review. The active pointer alone is the reader commit point.

Exit code zero and a version/commit receipt indicate successful **local** activation.
Verify current feature flags and review the private queue before considering release.
A nonzero result leaves public operations independent. Resolve the cause and rerun on
a successful snapshot. Do not bypass attestation or promote the cache directly.
If an older release expires or its checks no longer match, use native behavior.
No provider command restores or writes the core catalog, price data or saved baskets.
