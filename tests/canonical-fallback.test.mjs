import {test} from 'node:test';
import assert from 'node:assert/strict';
import {choosePhysicalFallback} from '../server/canonical-fallback.mjs';
const branch='a|1|2',code='7290000066318',asOf='2026-12-08';
const r={amount:500,date:'2026-11-24',sourceUrl:'https://example.invalid/direct',filename:'source.gz'};
const n={amount:600,date:'2026-12-07',sourceUrl:'https://example.invalid/over'};
test('newer national fallback wins over older direct retailer price',()=>{
 assert.deepEqual(choosePhysicalFallback(branch,code,r,n,asOf),{amount:600,date:n.date,sourceUrl:n.sourceUrl,filename:undefined});
});
test('same-day conflict and expired fallback fail closed',()=>{
 assert.equal(choosePhysicalFallback(branch,code,{...r,date:n.date},n,asOf),null);
 assert.equal(choosePhysicalFallback(branch,code,{...r,date:'2026-11-08'},null,asOf),null);
 assert.equal(choosePhysicalFallback(branch,code,{...r,date:'2026-12-09'},n,asOf),null);
});
test('identical reports keep the original file evidence',()=>{
 const out=choosePhysicalFallback(branch,code,{...r,date:n.date,amount:n.amount},n,asOf);
 assert.equal(out.filename,'source.gz');assert.equal(out.amount,600);
});

test('normalized GTIN-8 with a leading zero and malformed codes are handled safely',()=>{
 assert.equal(choosePhysicalFallback(branch,'1234565',r,null,asOf).amount,500);
 assert.equal(choosePhysicalFallback(branch,'1234566',r,null,asOf),null);
});
