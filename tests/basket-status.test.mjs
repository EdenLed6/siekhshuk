import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('offline Windows status warns only for active, unhealthy recovery jobs',()=>{
  const harness=String.raw`
    $ErrorActionPreference='Stop'
    $env:LOCALAPPDATA='fixture'
    . ./scripts/basket-status.ps1
    $time=[datetime]::UtcNow
    $clock=[DateTimeOffset]$time
    $script:warned=0
    function Show-ChicShukWarning { param($Text) $script:warned++ }
    function Test-Path { param($LiteralPath,$PathType)
      if ($LiteralPath -like '*settings.xml') { return $case -notin 'inactive','lost-settings' }
      if ($LiteralPath -like '*setup.xml') { return $case -ne 'manual' }
      return $case -ne 'no-directory'
    }
    function Get-ScheduledTask { param($TaskPath)
      if ($case -eq 'unavailable') { throw 'sensitive fixture' }
      foreach($n in 'Backup','Retention') {
        if ($n -eq 'Backup' -and $case -in 'inactive','no-job') { continue }
        if ($n -eq 'Retention' -and $case -in 'no-retention','manual') { continue }
        $state=if ($case -eq 'disabled') {'Disabled'} elseif ($case -eq 'running') {'Running'} else {'Ready'}
        [pscustomobject]@{TaskName="ChicShuk-Basket-$n";State=$state}
      }
    }
    function Get-ScheduledTaskInfo { param($TaskName,$TaskPath)
      $code=if($case -eq 'running'){267009}elseif($TaskName -eq "ChicShuk-Basket-$case"){1}else{0}
      $last=if($case -eq 'missed'){$time.AddHours(-40)}else{$time.AddMinutes(-3)}
      [pscustomobject]@{LastRunTime=$last;LastTaskResult=$code;NextRunTime=$time.AddHours(20)}
    }
    function Get-ChildItem { param($LiteralPath,$Filter,[switch]$File)
      if($case -eq 'empty'){return}
      $age=switch($case){'stale'{37} 'future'{-1} 'boundary'{36} default{1}}
      $stamp=$clock.AddHours(-$age).ToUnixTimeMilliseconds()
      $size=if($case -eq 'partial'){8}else{128}
      [pscustomobject]@{Name="csb-$stamp-1234567890abcdef.enc";Length=$size;Attributes=0}
      [pscustomobject]@{Name='sensitive fixture';Length=100;Attributes=0}
    }
    $now=[DateTimeOffset]::FromUnixTimeMilliseconds($clock.ToUnixTimeMilliseconds()).UtcDateTime
    $results=foreach($case in 'inactive','healthy','lost-settings','no-job','no-retention','Backup','Retention','disabled','missed','empty','stale','future','boundary','partial','no-directory','unavailable','running','manual'){
      $before=$script:warned
      $result=Get-ChicShukStatus -Now $now
      Invoke-ChicShukWarning $result
      [pscustomobject]@{case=$case;state=$result.State;popups=$script:warned-$before;issues=$result.Issues}
    }
    $results | ConvertTo-Json -Compress
  `;
  const output=execFileSync('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-Command',harness],
    {cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8',windowsHide:true,timeout:30000});
  assert.doesNotMatch(output,/sensitive fixture|1234567890abcdef/);
  const rows=JSON.parse(output);
  assert.equal(rows.length,18);
  for(const row of rows){
    const good=['healthy','boundary','running','manual'].includes(row.case);
    const expected=good?'OK':row.case==='inactive'?'Inactive':'Warning';
    assert.equal(row.state,expected,row.case);
    assert.equal(row.popups,Number(expected==='Warning'),row.case);
    assert.equal(row.issues.length>0,expected==='Warning',row.case);
  }
});
