import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';

const root=new URL('../.github/workflows/',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8').replaceAll('\r\n','\n');

test('the desktop alert suite is mandatory in CI and independent of the Worker build runtime',()=>{
  const ci=read('ci.yml');
  assert.match(ci,/^      - name: Verify local backup notifications with PowerShell\n        run: node --test tests\/basket-status\.powershell\.mjs$/m);
  const desktop=readFileSync(new URL('../../tests/basket-status.powershell.mjs',root),'utf8');
  assert.match(desktop,/basket-status\.ps1/);
  assert.match(desktop,/execFileSync\('pwsh'/);
  const manifest=JSON.parse(readFileSync(new URL('../../package.json',root),'utf8'));
  assert.equal(manifest.scripts.test,'node --test tests/*.test.mjs');
});

test('account monitoring has independent automatic triggers and uses neither secrets nor a checkout',()=>{
  const monitor=read('account-health.yml');
  assert.match(monitor,/schedule:\n    - cron: '4,14,24,34,44,54 /);
  assert.match(monitor,/workflow_run:\n    workflows: \["Nightly price refresh"\]\n    types: \[completed\]\n    branches: \[main\]/);
  assert.match(monitor,/permissions: \{\}/);
  assert.doesNotMatch(monitor,/uses:|secrets\.|github\.event\.|\$\{\{/);
  for(const uri of ['chicshuk.net','siekhshuk.edenledom6.workers.dev'])assert.ok(monitor.includes('https://'+uri));
  assert.ok(monitor.includes('/api/saved-baskets/health'));
  assert.ok(monitor.includes('signedIn'));
  assert.ok(monitor.includes('no-store'));
  assert.ok(monitor.includes('Promise.allSettled'));
});

test('automation uses immutable actions and keeps credentials out of checked out files',()=>{
  for(const name of readdirSync(root).filter(x=>/\.ya?ml$/.test(x))){
    const file=read(name);
    for(const [,action] of file.matchAll(/^\s*(?:- )?uses: (\S+)/gm)){
      if(action.startsWith('actions/cache/')){
        assert.equal(name,'nightly-prices.yml');
        assert.match(action,/^actions\/cache\/(restore|save)@0057852bfaa89a56745cba8c7296529d2fc39830$/);
        continue;
      }
      assert.match(action,/^actions\/[\w-]+@[a-f0-9]{40}$/,name);
    }
    const steps=file.split(/\n      - /);
    for(const step of steps.filter(s=>s.startsWith('uses: actions/checkout@'))){
      assert.match(step,/persist-credentials: false/,name);
    }
    if(name==='ci.yml'){
      assert.match(file,/contents: read/);
      assert.doesNotMatch(file,/contents: write|pull_request_target/);
      assert.match(file,/npm audit --audit-level=high/);
    }
  }
});

test('only weekly main jobs share bounded verified exports, including after collector failure',()=>{
  const file=read('nightly-prices.yml');
  const steps=file.split(/\n      - /);
  const cacheSteps=steps.filter(step=>step.includes('uses: actions/cache/'));
  assert.equal(cacheSteps.length,2);
  for(const step of cacheSteps){
    assert.match(step,/github.job == 'weekly'/);
    assert.match(step,/github.ref == 'refs\/heads\/main'/);
    assert.match(step,/steps.due.outputs.cache_day/);
    assert.match(step,/runner.temp }}\/verified-exports/);
    assert.doesNotMatch(step,/secrets\.|github.token|GH_TOKEN|price-diagnostics|verified-prices/);
  }
  assert.match(cacheSteps[1],/always\(\).*steps.cache_budget.outputs.save == 'true'/);
  assert.match(file,/--resume-weekly/);
  assert.match(file,/PRICE_RANGE_CACHE: .*verified-exports/);
  assert.ok(file.includes('print("cache_day="+today,file=out)'));
  assert.ok(file.includes('PRICE_RANGE_CACHE_DAY: ${{ steps.due.outputs.cache_day }}'));
  assert.match(file,/512 \* 1024 \* 1024/);
});

test('weekly brand lookup uses verified files and cannot block the price run',()=>{
  const file=read('nightly-prices.yml');
  const steps=file.split(/\n      - /);
  const step=steps.findIndex(s=>s.includes('python scripts/weekly_brands.py'));
  assert.ok(step>steps.findIndex(s=>s.includes('id: collect')));
  assert.ok(step<steps.findIndex(s=>s.includes('actions/upload-artifact')));
  assert.match(steps[step],/github.job == 'weekly'.*github.ref == 'refs\/heads\/main'.*steps.collect.outcome == 'success'/);
  assert.match(steps[step],/continue-on-error: true/);
  assert.match(steps[step],/steps.due.outputs.cache_day/);
  assert.match(steps[step+1],/steps.brands.outcome == 'failure'[\s\S]*::warning/);
  assert.doesNotMatch(steps[step],/secrets\.|GH_TOKEN|github.token|git add/);
  assert.match(file,/git add -f -- .*dist\/data\/product-identities\.json /);
});

test('gap reports stay in diagnostics and a reporting failure is visible without blocking prices',()=>{
  const file=read('nightly-prices.yml');
  const steps=file.split(/\n      - /);
  const gaps=steps.findIndex(step=>step.includes('id: gaps'));
  const upload=steps.findIndex(step=>step.includes('price-diagnostics-')&&step.includes('actions/upload-artifact'));
  assert.ok(gaps>steps.findIndex(step=>step.includes('id: collect')) && gaps<upload);
  assert.match(steps[gaps],/node scripts\/price-data-gaps.mjs "\$RUNNER_TEMP\/price-diagnostics"/);
  assert.match(steps[gaps],/continue-on-error: true/);
  assert.match(steps[gaps+1],/steps.gaps.outcome == 'failure'[\s\S]*::warning/);
  assert.doesNotMatch(steps[gaps],/github.token|secrets\.|git add/);
  assert.match(steps[upload],/price-diagnostics\/\*\.json/);
});

test('only the two bounded price pushes receive the explicit repository token',()=>{
  const file=read('nightly-prices.yml');
  assert.match(file,/id: checkout/);
  const steps=file.split(/\n      - /);
  const timed=steps.filter(s=>s.includes('GH_TOKEN:'));
  assert.equal(timed.length,2);
  for(const step of timed){
    assert.match(step,/git push origin HEAD:main/);
    assert.doesNotMatch(step,/npm |python |node |--force/);
    assert.match(step,/gh auth setup-git/);
    assert.match(step,/git remote get-url --push origin/);
  }
  const checks=steps.filter(s=>s.includes('python scripts/refresh_publication.py '));
  assert.equal(checks.length,2);
  for(const step of checks)assert.ok(step.includes('PRICE_PUBLICATION_BASE: ${{ steps.checkout.outputs.commit }}'));
  assert.match(file,/needs: refresh/);
  assert.match(file,/steps: \*refresh_steps/);
});

test('all browser entrypoints gate the exact CI job required by local price recovery',()=>{
  const ci=read('ci.yml');
  const [matrix,gate]=ci.split('\n  test-and-build:\n');
  assert.ok(gate&&matrix.includes('\n  browser:\n'));
  assert.match(gate,/needs: browser\n    if: always\(\)/);
  assert.match(gate,/run: test "\$\{\{ needs.browser.result \}\}" = "success"/);
  assert.match(gate,/run: node scripts\/deploy-cloudflare\.mjs --dry-run/);
  assert.doesNotMatch(ci,/continue-on-error|fail-fast: true/);
  const groups=matrix.match(/suite: \[([^\]]+)\]/)[1].split(', ');
  const sections=[...matrix.matchAll(/if: matrix\.suite == '([a-z]+)'\n        run: \|\n((?:          node tests\/browser-[\w-]+\.mjs\n)+)/g)];
  assert.deepEqual(sections.map(m=>m[1]),groups);
  const files=readdirSync(new URL('../../tests/',root)).filter(f=>/^browser-.*\.mjs$/.test(f));
  const nested='browser-shopping-decisions.mjs';
  assert.ok(readFileSync(new URL('../../tests/browser-shopping-flow.mjs',root),'utf8').includes(nested));
  const commands=sections.flatMap(m=>[...m[2].matchAll(/node tests\/(browser-[\w-]+\.mjs)/g)].map(x=>x[1]));
  assert.deepEqual(commands.sort(),files.filter(f=>f!==nested).sort());
});
