# Run setup once from a reviewed checkout, without elevation.
[CmdletBinding()]
param(
    [ValidateSet('Setup','Connect','Backup','Schedule','Quarantine','Check','Maintain')]
    [string]$Action = 'Check',
    [string]$Account,
    [string]$Database,
    [string]$Archive
)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'ChicShuk\BasketRecovery'
$bin = Join-Path $root 'scripts'
$archives = Join-Path $root 'archives'
$settings = Join-Path $root 'settings.xml'
$runner = Join-Path $bin 'basket-backup.ps1'
$schema = 'migrations\saved-baskets'
$modules = @('scripts\basket-backup.ps1','scripts\basket-backup.mjs',"$schema\0001.sql","$schema\0002.sql")
$source = Split-Path $PSScriptRoot -Parent
$task = 'ChicShuk-Basket-Backup'

function Confirm-RecoveryKey([securestring]$Key, [switch]$Reveal) {
    $value = [System.Net.NetworkCredential]::new('', $Key).Password
    if ($value -cnotmatch '^[a-fA-F0-9]{64}$') { throw 'Expected a 64-character hexadecimal recovery key.' }
    if ($Reveal) {
        Add-Type -AssemblyName System.Windows.Forms
        $prompt = 'Is the screen private? Display the recovery key now and save it in a password manager independent of this PC.'
        if ([Windows.Forms.MessageBox]::Show($prompt,'ChicShuk','YesNo','Warning','Button2') -ne 'Yes') { throw 'Cancelled.' }
        $form = [Windows.Forms.Form]::new()
        try {
            $form.Text = 'ChicShuk - Save this key privately, then close the window'
            $form.Width = 740
            $form.Height = 110
            $form.StartPosition = 'CenterScreen'
            $field = [Windows.Forms.TextBox]::new()
            $field.ReadOnly = $true
            $field.Dock = 'Fill'
            $field.Text = $value
            $form.Controls.Add($field)
            [void]$form.ShowDialog()
        } finally { $form.Dispose() }
    }
    $confirm = Read-Host 'Re-enter the saved recovery key from your password manager' -AsSecureString
    if ($value -cne [System.Net.NetworkCredential]::new('', $confirm).Password) { throw 'Key confirmation failed.' }
}

function Invoke-BasketMaintenance($Config, [string[]]$Command) {
    $nodePath = $Config.Node
    if ($nodePath -eq 'Packaged') {
        $nodePath = Join-Path (Split-Path (Split-Path $PSHOME -Parent) -Parent) 'node\bin\node.exe'
    }
    if (!(Test-Path -LiteralPath $nodePath -PathType Leaf)) { throw 'Missing Node.js runtime.' }
    $offline = $Command[0] -eq 'maintain'
    if ((!$offline -and ($Config.Token -isnot [securestring] -or !$Config.Token.Length)) -or $Config.Key -isnot [securestring]) {
        throw 'Invalid protected credentials.'
    }
    try {
        $env:CSB_ACCOUNT = $Config.Account
        $env:CSB_DATABASE = $Config.Database
        $env:NODE_OPTIONS = $null
        $env:CSB_TOKEN = if (!$offline) { [System.Net.NetworkCredential]::new('', $Config.Token).Password }
        $env:CSB_KEY = [System.Net.NetworkCredential]::new('', $Config.Key).Password
        $summary = & $nodePath (Join-Path $bin 'basket-backup.mjs') @Command
        $result = $LASTEXITCODE
    } finally {
        foreach ($name in 'CSB_ACCOUNT','CSB_DATABASE','CSB_TOKEN','CSB_KEY') {
            [Environment]::SetEnvironmentVariable($name, $null, 'Process')
        }
    }
    if ($result -ne 0 -or !$summary) { throw "Backup or recovery requires review. Exit code $result" }
    $report = $summary | ConvertFrom-Json
    if ($offline) {
        if ($null -eq $report.verifiedCopies -or $report.skipped -ne 0) { throw 'Offline verification requires review.' }
        Write-Output "Verified local archives: $($report.verifiedCopies)"
    } elseif ($Command[0] -eq 'backup') {
        if ($null -eq $report.verified -or $report.retentionWarnings -ne 0) { throw 'No verified backup.' }
        Write-Output "Verified basket count: $($report.verified)"
    } else {
        Write-Output "Restored: $($report.restored). Excluded: $($report.excluded)."
    }
}

function Save-VerifiedSettings($Config) {
    Invoke-BasketMaintenance $Config @('backup',$archives)
    # DPAPI binds these SecureStrings to the current Windows user and machine.
    $Config | Export-Clixml -LiteralPath $settings -NoClobber
}

if ($Action -eq 'Check' -or $Action -eq 'Setup') {
    foreach ($module in $modules) {
        if (!(Test-Path -LiteralPath (Join-Path $source $module) -PathType Leaf)) { throw 'Missing source file' }
    }
    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    & $node -e "require('node:sqlite')"
    if ($LASTEXITCODE -ne 0) { throw 'Install current Node.js LTS with node:sqlite' }
    if ($Action -eq 'Check') { Write-Output 'Backup sources and SQLite runtime available.'; return }
    if ($Account -notmatch '^[a-f0-9]{32}$' -or $Database -notmatch '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$') { throw 'Check account and database identifiers' }
    if (Test-Path -LiteralPath $settings) { throw 'Existing DPAPI settings preserved. See the credential rotation instructions.' }
    foreach ($directory in $archives,$bin,(Join-Path $root $schema)) {
        New-Item -ItemType Directory -Path $directory -Force | Out-Null
    }
    foreach ($module in $modules) {
        Copy-Item -LiteralPath (Join-Path $source $module) -Destination (Join-Path $root $module)
    }
    $key = Read-Host 'Recovery key from the external password manager (64 random hex characters)' -AsSecureString
    Confirm-RecoveryKey $key
    $token = Read-Host 'Cloudflare token with D1 Read only' -AsSecureString
    Save-VerifiedSettings ([pscustomobject]@{Node=$node; Account=$Account; Database=$Database; Key=$key; Token=$token})
    Write-Output 'Local setup and first backup complete. Check the result before Schedule.'
    return
}

if ($PSScriptRoot -ne $bin) { throw 'Run the installed copy under LocalAppData.' }
if ($Action -eq 'Maintain') {
    $prepared = Import-Clixml -LiteralPath (Join-Path $root 'setup.xml')
    Invoke-BasketMaintenance ([pscustomobject]@{Node='Packaged';Account=$prepared.Account;Database=$prepared.Database;Key=$prepared.Key}) @('maintain',$archives)
    return
}
$justVerified = $false
if ($Action -eq 'Connect' -and !(Test-Path -LiteralPath $settings)) {
    $prepared = Import-Clixml -LiteralPath (Join-Path $root 'setup.xml')
    if ($prepared.Key -isnot [securestring]) { throw 'Missing protected recovery key.' }
    Confirm-RecoveryKey $prepared.Key -Reveal
    $token = Read-Host 'Cloudflare token with D1 Read only' -AsSecureString
    Save-VerifiedSettings ([pscustomobject]@{Node='Packaged'; Account=$prepared.Account; Database=$prepared.Database; Key=$prepared.Key; Token=$token})
    $justVerified = $true
}
$config = Import-Clixml -LiteralPath $settings
if ($Action -in 'Connect','Schedule') {
    if (!$justVerified) { Invoke-BasketMaintenance $config @('backup',$archives) }
    if ($config.Node -eq 'Packaged') {
        $exe = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $argsText = (Get-Content -Raw -LiteralPath (Join-Path $root 'task-args.txt')).Trim()
        if (!$argsText) { throw 'Missing task arguments.' }
    } else {
        $exe = (Get-Process -Id $PID).Path
        if ((Split-Path $exe -Leaf) -notin 'pwsh.exe','powershell.exe') { throw 'Use the PowerShell console to schedule the backup.' }
        $argsText = '-NonInteractive -NoProfile -WindowStyle Hidden -File "' + $runner + '" -Action Backup'
    }
    $job = New-ScheduledTaskAction -Execute $exe -WorkingDirectory $root -Argument $argsText
    $trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddMinutes(195))
    $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    $options = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
    $existing = Get-ScheduledTask -TaskPath '\' | Where-Object TaskName -eq $task
    if (!$existing) {
        Register-ScheduledTask -TaskName $task -Action $job -Trigger $trigger -Settings $options -Principal $principal | Out-Null
    } elseif ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Execute -ne $exe -or
              $existing.Actions[0].Arguments -cne $argsText -or $existing.State -ne 'Ready') {
        throw 'Existing task differs or is busy. Review before proceeding.'
    }
    $before = @(Get-ChildItem -LiteralPath $archives -File -Filter 'csb-*.enc' | Select-Object -ExpandProperty Name)
    $started = (Get-Date).AddSeconds(-1)
    $deadline = (Get-Date).AddMinutes(2)
    Start-ScheduledTask -TaskName $task -TaskPath '\'
    do {
        Start-Sleep -Seconds 2
        $info = Get-ScheduledTaskInfo -TaskName $task -TaskPath '\'
        $state = (Get-ScheduledTask -TaskName $task -TaskPath '\').State
        if ($info.LastRunTime -ge $started -and $state -eq 'Ready') {
            $fresh = Get-ChildItem -LiteralPath $archives -File -Filter 'csb-*.enc' |
                Where-Object { $_.Name -notin $before -and $_.Length -gt 32 }
            if ($info.LastTaskResult -ne 0 -or !$fresh -or $info.NextRunTime -le (Get-Date)) {
                throw 'Scheduled backup verification failed. Check task result and next run time.'
            }
            $info | Select-Object TaskName,LastRunTime,LastTaskResult,NextRunTime
            return
        }
    } while ((Get-Date) -lt $deadline)
    throw 'Scheduled backup did not complete in two minutes. Inspect Task Scheduler.'
}

$command = @('backup',$archives)
if ($Action -eq 'Quarantine') {
    if ($Archive -cnotmatch '^csb-[0-9]{13}-[a-f0-9]{16}\.enc$') { throw 'Specify the archive filename only' }
    $output = Join-Path $root ('quarantine-' + [guid]::NewGuid().ToString() + '.sqlite')
    $command = @('quarantine',$archives,$Archive,$output)
}
Invoke-BasketMaintenance $config $command
if ($Action -eq 'Quarantine') { Write-Output "Private SQLite file for review only: $output" }
