# Read only task state, file names and sizes. Do not load credentials or open archives.
[CmdletBinding()]
param([ValidateSet('Status','Warn')][string]$Action='Status')

function Get-ChicShukStatus {
    param([datetime]$Now=[datetime]::UtcNow)
    $ErrorActionPreference='Stop'
    $issues=@()
    $latest=$null
    try {
        $root=Join-Path $env:LOCALAPPDATA 'ChicShuk\BasketRecovery'
        $settings=Test-Path -LiteralPath (Join-Path $root 'settings.xml') -PathType Leaf
        $prepared=Test-Path -LiteralPath (Join-Path $root 'setup.xml') -PathType Leaf
        $tasks=@(Get-ScheduledTask -TaskPath '\' | Where-Object { $_.TaskName -in 'ChicShuk-Basket-Backup','ChicShuk-Basket-Retention' })
        if (!$settings -and !($tasks | Where-Object TaskName -eq 'ChicShuk-Basket-Backup')) {
            return [pscustomobject]@{State='Inactive';Issues=@();LatestUtc=$null}
        }
        if (!$settings) { $issues+='Backup settings missing.' }
        foreach ($name in 'Backup','Retention') {
            $task=$tasks | Where-Object TaskName -eq "ChicShuk-Basket-$name"
            if (!$task) {
                # Manual installations perform retention inside the backup job.
                if ($name -eq 'Backup' -or $prepared) { $issues+="$name task missing." }
                continue
            }
            $info=Get-ScheduledTaskInfo -TaskName $task.TaskName -TaskPath '\'
            $last=$info.LastRunTime.ToUniversalTime()
            if ($task.State -eq 'Running' -and $last -ge $Now.AddMinutes(-10) -and $last -le $Now) { continue }
            if ($task.State -ne 'Ready' -or $info.LastTaskResult -ne 0) {
                $issues+="$name task failed, disabled or not ready."
            } elseif ($last -lt $Now.AddHours(-36) -or $last -gt $Now -or !$info.NextRunTime -or $info.NextRunTime.ToUniversalTime() -le $Now) {
                $issues+="$name task overdue or schedule invalid."
            }
        }
        $archives=Join-Path $root 'archives'
        if (Test-Path -LiteralPath $archives -PathType Container) {
            foreach ($item in Get-ChildItem -LiteralPath $archives -File -Filter 'csb-*.enc') {
                if ($item.Name -cnotmatch '^csb-(\d{13})-[0-9a-f]{16}\.enc$') { continue }
                $stamp=[DateTimeOffset]::FromUnixTimeMilliseconds([long]$Matches[1]).UtcDateTime
                if ($item.Length -le 32 -or $item.Attributes -band [IO.FileAttributes]::ReparsePoint -or $stamp -gt $Now) {
                    $issues+='Unexpected archive metadata. Check the clock and archive integrity.'
                } elseif (!$latest -or $stamp -gt $latest) { $latest=$stamp }
            }
        }
        if (!$latest) { $issues+='No encrypted archive found.' }
        elseif ($latest -lt $Now.AddHours(-36)) { $issues+='Newest archive is older than 36 hours.' }
    } catch {
        $issues+='Could not check the local backup. Inspect Task Scheduler and folder access.'
    }
    $state=if ($issues.Count) { 'Warning' } else { 'OK' }
    return [pscustomobject]@{State=$state;Issues=@($issues | Select-Object -Unique);LatestUtc=$latest}
}

function Show-ChicShukWarning {
    param([string]$Text)
    Add-Type -AssemblyName System.Windows.Forms
    [void][Windows.Forms.MessageBox]::Show($Text,'ChicShuk backup','OK','Warning')
}

function Invoke-ChicShukWarning($Result) {
    if ($Result.State -eq 'Warning') {
        Show-ChicShukWarning (($Result.Issues -join [Environment]::NewLine)+[Environment]::NewLine+'Open ChicShuk Status and review the last backup and retention results.')
    }
}

if ($MyInvocation.InvocationName -eq '.') { return }
$ErrorActionPreference='Stop'
$result=Get-ChicShukStatus
if ($Action -eq 'Warn') {
    Invoke-ChicShukWarning $result
} elseif ($result.State -eq 'Inactive') {
    Write-Output 'Daily backup not configured. Run ChicShuk Backup when ready.'
} else {
    Write-Output "Local backup status: $($result.State)"
    if ($result.LatestUtc) { Write-Output "Newest archive (UTC): $($result.LatestUtc.ToString('u'))" }
    Write-Output $result.Issues
}
if ($result.State -eq 'Warning') { exit 1 }
