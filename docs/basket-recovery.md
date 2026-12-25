# Saved basket recovery

## Boundaries

This operator tool is opt-in. Publishing the Worker never enables it. The owner must approve the storage device, retention and access controls before activation. Use a trusted, encrypted, non-synced local disk and an OS account limited to the operator. Keep archives, settings, keys and extracted files out of Git, chat, tickets, cloud sync and CI. Never put secrets in a command line. A compromised Windows account can use DPAPI, so protect the Windows login as well.

The backup process sends one [D1 query](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/) using D1 Read. Confirm API token access is limited to the intended Cloudflare account and understand that this permission may cover other D1 databases there. A backup includes basket metadata, contents, versions, timestamps and pseudonymous owner IDs for existing baskets. Accounts with no baskets, pending logins, sessions, Google credentials and device preferences are excluded. No live D1 writes are implemented.

The tool rejects incomplete, oversized or non-primary responses. Bounds are 10,000 baskets, 32 MiB response, 30 seconds, no automatic retries. The SQL counts all matching rows and reads owner identifiers, so monitor Cloudflare's free read quota before scheduling and as usage grows. Reassess before scaling. A verified empty inventory is valid.

## First setup

1. Use a reviewed checkout of main, a trusted PowerShell console and a current Node.js LTS installation with built-in SQLite in a stable path. Do not weaken OS execution policy. Run the check below.
2. Generate a random 32-byte key represented as 64 hexadecimal characters in a secure password manager independent of this Windows PC. Confirm access through a separate recovery route. Losing this key makes encrypted copies unusable.
3. Obtain a dedicated, expiring Cloudflare D1 Read token and note the account and production D1 IDs. Verify the IDs against the site's saved basket binding. Supply secrets only through the two masked prompts, recovery key first and token second. The launcher stores both with Windows user and machine protection under LocalAppData. The invoked Node process receives them temporarily in its environment.
4. Run a manual backup. Require exit success and verified count consistent with expected scale. Inspect the encrypted archive timestamp. Only then schedule it.

~~~powershell
.\scripts\basket-backup.ps1 -Action Check
$account = Read-Host 'Cloudflare account ID'
$database = Read-Host 'Production D1 database ID'
.\scripts\basket-backup.ps1 -Action Setup -Account $account -Database $database
$runner = Join-Path $env:LOCALAPPDATA 'ChicShuk\BasketRecovery\scripts\basket-backup.ps1'
& $runner -Action Backup
& $runner -Action Schedule
Get-ScheduledTaskInfo -TaskName ChicShuk-Basket-Backup
~~~

The task runs as the signed-in user at 03:15 local time with missed-start recovery. The machine needs network access and must be powered on. Check LastTaskResult and the latest verified copy daily. An error, retention warning or copy older than 36 hours needs investigation. The task does not send notifications. Installation copies the reviewed scripts and schema locally. Revalidate after schema changes, token expiration, runtime upgrades or path changes.

AES-256-GCM binds each archive to its account and database IDs. At the start of each backup attempt, authenticated copies aged seven days or older expire even during D1 outages. During long failures this can expire the last copy. No expiry runs while the device or task is stopped. Corrupt files, foreign keys, mismatched names and quarantine files require manual review and removal. Verify the PC clock first.

For credential rotation, pause the task, retain the independent recovery key, move settings.xml to protected temporary storage, rerun Setup with the same key and IDs and a new token, verify Backup, then resume the task. Revoke superseded tokens and dispose of obsolete settings. Rotating the recovery key requires separately tracking and expiring older archives with their original key.

## Incident procedure

1. Restrict access and stop writes before reconciliation. Record incident time and the last verified backup. Preserve the current authoritative inventory before any provider rollback. Use D1 Time Travel only under a separately approved plan. Rolling back D1 first can make already deleted records appear current.
2. For a replacement PC, restore access to the password manager, use the same IDs and recovery key, create a new read-only token and run Setup. Copy the encrypted archive from the surviving disk into the installed archives directory. Loss of both the disk and D1 is outside this design.
3. Use Quarantine only with the original, current, trusted database. It reads current IDs, owners, versions and timestamps again. It excludes removed and changed baskets, reconstructs matching owners and leaves session and login tables empty. If D1 is unavailable or its inventory was rolled back, stop. Without a trustworthy later record of deletions there is no safe automatic restoration. Never substitute an older backup as that evidence.

~~~powershell
$archive = Read-Host 'Archive filename only'
& $runner -Action Quarantine -Archive $archive
~~~

4. The output is a new private **plaintext SQLite file**. Check excluded counts, ownership, versions, integrity and absence of sessions in isolation. An empty inventory recovers no baskets. Never replace production with the output. It omits newer baskets and changes. Revalidate against current records immediately before any separately approved repair. If integrity or deletion evidence is uncertain keep access closed. Remove the plaintext copy after review.
5. Retest login, basket separation, saves and logout after any approved repair. Record timestamps and aggregate results only. Rehearse after schema changes and at least quarterly with synthetic data.

~~~text
node --test tests/basket-backup.test.mjs tests/basket-restore.test.mjs
~~~
