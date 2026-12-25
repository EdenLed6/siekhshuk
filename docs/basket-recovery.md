# Saved basket recovery

## Boundaries

This operator tool is opt-in. Publishing the Worker never enables it. The owner must approve the storage device, retention and access controls before activation. Use a trusted, encrypted, non-synced local disk and an OS account limited to the operator. Keep archives, settings, keys and extracted files out of Git, chat, tickets, cloud sync and CI. Never put secrets in a command line. A compromised Windows account can use DPAPI, so protect the Windows login as well.

The backup process sends one [D1 query](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/) using D1 Read. Confirm API token access is limited to the intended Cloudflare account and understand that this permission may cover other D1 databases there. A backup includes basket metadata, contents, versions, timestamps and pseudonymous owner IDs for existing baskets. Accounts with no baskets, pending logins, sessions, Google credentials and device preferences are excluded. No live D1 writes are implemented.

The tool rejects incomplete, oversized or non-primary responses. Bounds are 10,000 baskets, 32 MiB response, 30 seconds, no automatic retries. The SQL counts all matching rows and reads owner identifiers, so monitor Cloudflare's free read quota before scheduling and as usage grows. Reassess before scaling. A verified empty inventory is valid.

## First setup

### Prepared Windows installation

Use the operator-provided local launcher from the signed-in Windows account that prepared the installation. It runs the installed script with `-Action Connect` in the packaged PowerShell host. The private installation under `%LOCALAPPDATA%\ChicShuk\BasketRecovery` requires a DPAPI-protected `setup.xml` containing the recovery key and Cloudflare account and database identifiers, an archives directory, reviewed task arguments, both backup scripts and the schema files. Protect the launcher, runtime and configuration against changes by other users.

1. Obtain a dedicated, expiring Cloudflare D1 Read token limited to the intended account. Confirm which databases it can read. Keep the token private.
2. Stop any screen sharing or recording. Confirm the local prompt to display the key. Save the entire 64-character key in a password manager recoverable independently of the PC. Close the key window. Re-enter the saved key in the masked prompt, then enter the token in the second masked prompt. Avoid clipboard history and cloud clipboard sync.
3. Connect checks a fresh encrypted backup before saving the protected configuration. It registers the daily task and requests a second backup through Task Scheduler. Require a zero task result, a new archive and a future next run. Allow up to two minutes for verification. An initial run cannot prove a future unattended start.
4. If the check fails, review the error and task status. Rerunning Connect after settings have been saved reuses them. It will not replace a different task. Protect both `setup.xml` and `settings.xml`. If credentials change, follow the rotation procedure below.

### Manual Windows setup

1. Use a reviewed checkout of main, a trusted PowerShell console and a current Node.js LTS installation with built-in SQLite in a stable path. Do not weaken OS execution policy. Run the check below.
2. Generate a random 32-byte key represented as 64 hexadecimal characters in a secure password manager independent of this Windows PC. Confirm access through a separate recovery route. Losing this key makes encrypted copies unusable.
3. Obtain a dedicated, expiring Cloudflare D1 Read token and note the account and production D1 IDs. Verify the IDs against the site's saved basket binding. Supply secrets only through masked prompts. Enter the key twice and then the token. The launcher stores both with Windows user and machine protection under LocalAppData. The invoked Node process receives them temporarily in its environment.
4. Setup verifies a first backup before storing settings. Check the verified count against expected scale. Schedule verifies another fresh backup and requests an immediate run through Task Scheduler. Check the result and next run.

~~~powershell
.\scripts\basket-backup.ps1 -Action Check
$account = Read-Host 'Cloudflare account ID'
$database = Read-Host 'Production D1 database ID'
.\scripts\basket-backup.ps1 -Action Setup -Account $account -Database $database
$runner = Join-Path $env:LOCALAPPDATA 'ChicShuk\BasketRecovery\scripts\basket-backup.ps1'
& $runner -Action Schedule
Get-ScheduledTaskInfo -TaskName ChicShuk-Basket-Backup
~~~

The task runs as the signed-in user at 03:15 local time with missed-start recovery. The machine needs network access and must be powered on. Check LastTaskResult and the latest verified copy daily. An error, retention warning or copy older than 36 hours needs investigation. The task does not send notifications. Installation copies the reviewed scripts and schema locally. Revalidate after schema changes, token expiration, runtime upgrades or path changes.

AES-256-GCM binds each archive to its account and database IDs. At the start of each backup attempt, authenticated copies aged seven days or older expire even during D1 outages. During long failures this can expire the last copy. No expiry runs while the device or task is stopped. Corrupt files, foreign keys, mismatched names and quarantine files require manual review and removal. Verify the PC clock first.

For credential rotation, pause the task, retain the independent recovery key and move settings.xml to protected temporary storage. Use the same installation mode with the original key and IDs and a new token. For a prepared installation, verify the original setup.xml is still available and re-enable the matching task before running Connect again. For a manual installation, rerun Setup and resume the task after verification. Revoke superseded tokens and dispose of obsolete settings. Rotating the recovery key requires separately tracking and expiring older archives with their original key.

## Optional offline Windows warning

The backup and retention jobs do not send notifications. To add an independent local check, copy the reviewed status script into the private installation and test the read-only display from the signed-in Windows account.

~~~powershell
$folder = Join-Path $env:LOCALAPPDATA 'ChicShuk\BasketRecovery\scripts'
$watch = Join-Path $folder 'basket-status.ps1'
if (Test-Path -LiteralPath $watch) { throw 'Review the existing status script before replacement.' }
Copy-Item -LiteralPath '.\scripts\basket-status.ps1' -Destination $watch
if ((Get-FileHash $watch).Hash -ne (Get-FileHash '.\scripts\basket-status.ps1').Hash) { throw 'Unexpected installed script' }
& $watch -Action Status
~~~

To enable alerts, schedule a separate task named **ChicShuk-Basket-Warning** in Windows Task Scheduler. Use the same limited account, run only while signed in, daily at 04:00 local time, start after a missed run, no network requirement, and ignore overlapping runs. Use the same trusted PowerShell 7 launcher as the retention task, with the installed **basket-status.ps1** script and **-Action Warn**. For a stable PowerShell 7 installation, select its absolute executable path and use the following arguments, replacing the script path with the absolute path printed by `$watch`.

~~~text
-NoLogo -NoProfile -NonInteractive -STA -WindowStyle Hidden -File "%LOCALAPPDATA%\ChicShuk\BasketRecovery\scripts\basket-status.ps1" -Action Warn
~~~

Run the warning task once and verify its next run. An inactive setup is silent. After setup, an absent, disabled, failed or overdue backup, a failed or missing prepared retention task, or a missing or stale archive triggers a local dialog. Alerts exit with code 1 after dismissal. A healthy or unconfigured check exits with code 0. Inspect the separate backup task to distinguish these states. There is no network request, email or remote notification. A signed-out or powered-off device cannot display an alert. A successfully dismissed window does not repair a failed task.

The warning uses the archive filename timestamp in UTC and basic file metadata. It does not decrypt archives or certify their integrity. Keep the retention verification job enabled. A file older than 36 hours needs attention even if a task recently returned success.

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
