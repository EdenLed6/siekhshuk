import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {auditVisuals} from './catalog-visual-audit.mjs';
import {productVisual} from '../dist/product-visuals.mjs';
import {brandEvidence,brandOptions} from '../dist/brand-picker.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url),'utf8'));
const produce=read('produce');
const weighted=new Set(produce.products.filter(item=>item.kind==='weighed'&&item.unit==='kg').map(item=>item.id));
const {rows,summary}=auditVisuals({catalog:read('catalog'),produce,
  assortment:read('assortment'),identities:read('product-identities')},productVisual);
const active=rows.filter(row=>!row.review&&!weighted.has(row.id));
assert.equal(active.length,summary.packaged-summary.review);
const counts=brandOptions(active);
const metrics={total:rows.length,active:active.length,brands:counts.size,
  name:0,label:0,unresolved:0,missingSourceLabel:0,recoveredFromTitle:0};
for(const row of active){
  const match=brandEvidence(row);
  metrics[match?.from||'unresolved']++;
  if(!row.brand){
    metrics.missingSourceLabel++;
    if(match?.from==='name')metrics.recoveredFromTitle++;
  }
}
assert.equal(metrics.active,metrics.name+metrics.label+metrics.unresolved);
assert.equal(metrics.name+metrics.label,[...counts.values()].reduce((a,b)=>a+b,0));
console.log(JSON.stringify({metrics,counts:Object.fromEntries([...counts].sort((a,b)=>b[1]-a[1]))},null,2));
