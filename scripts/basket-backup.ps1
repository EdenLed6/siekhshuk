# Windows PowerShell 5.1. Run setup once from a reviewed checkout, without elevation.
[CmdletBinding()]
param(
    [ValidateSet('Setup','Backup','Schedule','Quarantine','Check')]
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
    $token = Read-Host 'Cloudflare token with D1 Read only' -AsSecureString
    # Windows DPAPI binds these SecureStrings to the current OS user and machine.
    [pscustomobject]@{Node=$node; Account=$Account; Database=$Database; Key=$key; Token=$token} |
        Export-Clixml -LiteralPath $settings -NoClobber
    Write-Output 'Local setup complete. Run Backup and check its result before Schedule.'
    return
}

if ($PSScriptRoot -ne $bin) { throw 'Run the installed copy under LocalAppData.' }
$config = Import-Clixml -LiteralPath $settings
if ($Action -eq 'Schedule') {
    if (!(Get-ChildItem -LiteralPath $archives -File -Filter 'csb-*.enc')) { throw 'Run Backup first' }
    $exe = (Get-Process -Id $PID).Path
    if ((Split-Path $exe -Leaf) -notin 'pwsh.exe','powershell.exe') { throw 'Use the PowerShell console to schedule the backup.' }
    $argsText = '-NonInteractive -NoProfile -WindowStyle Hidden -File "' + $runner + '" -Action Backup'
    $job = New-ScheduledTaskAction -Execute $exe -WorkingDirectory $root -Argument $argsText
    $trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddMinutes(195))
    $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    $options = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
    Register-ScheduledTask -TaskName $task -Action $job -Trigger $trigger -Settings $options -Principal $principal | Select-Object TaskName,State
    return
}

$command = @('backup',$archives)
if ($Action -eq 'Quarantine') {
    if ($Archive -cnotmatch '^csb-[0-9]{13}-[a-f0-9]{16}\.enc$') { throw 'Specify the archive filename only' }
    $output = Join-Path $root ('quarantine-' + [guid]::NewGuid().ToString() + '.sqlite')
    $command = @('quarantine',$archives,$Archive,$output)
}
try {
    $env:CSB_ACCOUNT = $config.Account
    $env:CSB_DATABASE = $config.Database
    $env:CSB_TOKEN = [System.Net.NetworkCredential]::new('', $config.Token).Password
    $env:CSB_KEY = [System.Net.NetworkCredential]::new('', $config.Key).Password
    & $config.Node (Join-Path $bin 'basket-backup.mjs') @command
    $result = $LASTEXITCODE
} finally {
    foreach ($name in 'CSB_ACCOUNT','CSB_DATABASE','CSB_TOKEN','CSB_KEY') {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
}
if ($result -ne 0) { throw "Backup or recovery requires review. Exit code $result" }
if ($Action -eq 'Quarantine') { Write-Output "Private SQLite file for review only: $output" }
