# Run from a clean, reviewed main checkout. The task never runs with administrator privileges.
[CmdletBinding()]
param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$name = 'ChicShuk-Pricebook-Recovery'
$homePath = Join-Path $env:LOCALAPPDATA 'ChicShuk\PricebookRecovery'
$source = Split-Path -Parent $PSScriptRoot
if ((Get-TimeZone).Id -ne 'Israel Standard Time') { throw 'This schedule requires the Israel time zone.' }
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$existing = Get-ScheduledTask | Where-Object TaskName -eq $name
if ($existing -and ($existing.Description -ne 'ChicShuk same-day branch recovery' -or
    $existing.TaskPath -ne '\' -or $existing.Actions.WorkingDirectory -ne $homePath)) {
    throw 'Task name is already in use.'
}
if ($existing -and $existing.State -eq 'Running') { throw 'Recovery already running.' }
$python = Get-AppxPackage 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending |
    Select-Object -First 1 | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\python\python.exe' }
if (-not $python -or -not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Python runtime unavailable.' }
$modules = & $python -I -B -c "import runpy,sys;print('\n'.join(runpy.run_path(sys.argv[1])['PINNED']))" (Join-Path $PSScriptRoot 'local_price_backup.py')
if ($LASTEXITCODE -ne 0 -or -not $modules) { throw 'Missing recovery manifest.' }
$head = git -C $source rev-parse HEAD
$remote = git -C $source ls-remote https://github.com/EdenLed6/siekhshuk.git refs/heads/main
if ($LASTEXITCODE -ne 0 -or -not $remote -or $remote.Split()[0] -ne $head) { throw 'Use the published main revision.' }
foreach ($module in $modules) {
    if ($module -notmatch '^[a-z_]+$') { throw 'Invalid module.' }
    $rel = "scripts/$module.py"
    $hash = git -C $source hash-object --no-filters $rel
    if ($LASTEXITCODE -ne 0 -or $hash -ne (git -C $source rev-parse "HEAD:$rel")) { throw "Unreviewed file $rel" }
}
$launcher = @'
$ErrorActionPreference = 'Stop'
$runtime = Get-AppxPackage 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1
$python = Join-Path $runtime.InstallLocation 'dependencies\python\python.exe'
$env:Path = 'C:\Program Files\Git\cmd;' + $env:SystemRoot + '\System32;' + $env:SystemRoot
& $python -I -B -X utf8 '.\scripts\local_price_backup.py' --publish --scheduled
exit $LASTEXITCODE
'@
$command = $launcher.Trim() -replace '\r?\n','; '
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -WorkingDirectory $homePath -Argument ('-NonInteractive -NoProfile -WindowStyle Hidden -Command "' + $command + '"')
$triggers = foreach ($clock in '01:17','08:45','13:35','19:35') {
    New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.Add([timespan]::Parse($clock)))
}
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -RunOnlyIfNetworkAvailable -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 45) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
if ($CheckOnly) { Write-Output 'Verified scheduled action and all pinned modules.'; return }
$destination = Join-Path $homePath 'scripts'
New-Item -ItemType Directory -Path $destination -Force | Out-Null
foreach ($module in $modules) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "$module.py") -Destination $destination -Force
}
Register-ScheduledTask -TaskName $name -Description 'ChicShuk same-day branch recovery' -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Force | Select-Object TaskName,State
