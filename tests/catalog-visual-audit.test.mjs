import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {auditVisuals,writePrivateAudit} from '../scripts/catalog-visual-audit.mjs';

const data={
  catalog:{products:[{id:'001',name:'pinned',brand:'a',size:'100 g'}]},
  produce:{products:[{id:'produce:pear',name:'pear',kind:'weighed',unit:'kg'},{id:'other',name:'invalid'}]},
  assortment:{
    rows:[['1','other size','a','500 g'],['2','new'],['3','same','a','10 g'],['4','same','a','10 g'],
      ['6','קופון מבצע'],['7','same','b','10 g'],['8','=CMD("foo")'],['','no id']],
    preserved:[[['2','previous'],'2026-01-01','changed'],[['5','saved'],'2026-01-01','missing']]
  },
  identities:{rows:{1:['other size','a','500 g','different pack','maker',3,3]}}
};

function visual(p){
  if(p.choices)return {kind:'photo',key:'family'};
  if(p.id==='001')return {kind:'exact',key:'pack'};
  if(p.id==='3'||p.id==='4')return {kind:'render',key:'render'};
  if(p.kind==='weighed')return {kind:'photo',key:'pear'};
  return {kind:'illustration',key:'fallback'};
}

test('the public aggregate accounts for every input row, visible SKU and grouped card',()=>{
  const {summary,rows,excludedRows}=auditVisuals(data,visual);
  assert.equal(summary.input.raw,13);
  assert.deepEqual(summary.excluded,{superseded:1,duplicate:1,nonWeighed:1,invalid:1,checkout:1});
  assert.equal(excludedRows.length,5);
  assert.equal(excludedRows.find(row=>row.reason==='superseded').name,'new');
  assert.equal(rows.length,8);
  assert.equal(rows.find(p=>p.id==='001').fullName,'');
  assert.equal(rows.find(p=>p.id==='2').name,'previous');
  assert.equal(summary.review,2);
  assert.equal(summary.packaged,7);
  assert.equal(summary.loose,1);
  assert.equal(summary.skus.exact,1);
  assert.equal(summary.skus.photo,1);
  assert.equal(summary.skus.render,2);
  assert.equal(summary.skus.illustration,4);
  assert.equal(summary.skus.noPhoto,6);
  assert.equal(summary.skus.distinctAssets,4);
  assert.equal(summary.cards.total,7);
  assert.equal(summary.cards.photo,2);
  assert.equal(summary.grouped.total,1);
  assert.equal(summary.grouped.photo,1);
  assert.equal(summary.distinctAssets,5);
  assert.deepEqual(summary.assetsByKind,{exact:1,photo:2,render:1,illustration:1});
  assert.equal(summary.currentPackShotsMissing,4);
  assert.equal(summary.exactPackShotsMissing,6);
  assert.equal(summary.producePhotosMissing,0);
  assert.equal(summary.gaps,6);
  assert.equal(auditVisuals(data,()=>({kind:'illustration',key:'fallback'})).summary.gaps,8);
  assert.doesNotMatch(JSON.stringify(summary),/pinned|pear|CMD|001|previous/);
  assert.deepEqual(auditVisuals(data,visual),{summary,rows,excludedRows});
  assert.throws(()=>auditVisuals(data,()=>({kind:'unverified',key:'a'})),/visual/);
  assert.throws(()=>auditVisuals(data,()=>({kind:'exact',key:''})),/visual/);
});

test('local exports contain UTF-8, escaped values and all gaps without publishing private rows',t=>{
  const base=mkdtempSync(join(tmpdir(),'visual-audit-'));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const dir=join(base,'report'),audit=auditVisuals(data,visual);
  assert.throws(()=>writePrivateAudit(audit,'dist/private'),/outside/);
  writePrivateAudit(audit,dir);
  assert.throws(()=>writePrivateAudit(audit,dir),/EEXIST/);
  const read=file=>readFileSync(join(dir,file),'utf8');
  assert.deepEqual(JSON.parse(read('summary.json')),audit.summary);
  assert.match(read('products.csv'),/^\uFEFF/);
  assert.match(read('products.csv'),/'=CMD\(""foo""\)/);
  assert.match(read('products.csv'),/"001"/);
  assert.doesNotMatch(read('gaps.csv'),/pinned|pear|קופון/);
  assert.equal(read('gaps.csv').trim().split('\n').length,7);
  assert.match(read('excluded.csv'),/קופון מבצע/);
  assert.equal(read('excluded.csv').trim().split('\n').length,6);
});

test('separate scheduled audit publishes only aggregate JSON and cannot write to the repository',()=>{
  const file=readFileSync(new URL('../.github/workflows/catalog-visual-audit.yml',import.meta.url),'utf8');
  assert.match(file,/schedule:[\s\S]*cron: '41 17 \* \* 0'/);
  assert.match(file,/contents: read/);
  assert.match(file,/persist-credentials: false/);
  assert.match(file,/dist\/data\/assortment\.json/);
  assert.match(file,/node scripts\/visual-rights\.mjs[\s\S]*node scripts\/catalog-visual-audit\.mjs/);
  assert.match(file,/node scripts\/catalog-visual-audit\.mjs > "\$RUNNER_TEMP\/summary\.json"/);
  assert.match(file,/path: \$\{\{ runner.temp \}\}\/summary\.json/);
  assert.match(file,/node scripts\/brand-coverage\.mjs > "\$RUNNER_TEMP\/brands\.json"/);
  assert.match(file,/name: catalog-brand-coverage\s+path: \$\{\{ runner.temp \}\}\/brands\.json/);
  assert.doesNotMatch(file,/--private|\.csv|secrets\.|write|nightly_price_refresh/);
});
