import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identity,resolvePrice,deriveViews,shadowBasket,buildCanonicalShadow,compareProduce} from '../server/canonical-prices.mjs';
import {readFile} from 'node:fs/promises';
function checkCases(assert){
 const a={branch:'a|1|1',channel:'physical',code:'7290000066318',currency:'ILS',unit:'package',status:'available',date:'2026-12-07',agorot:500,evidence:{family:'over',view:'national',url:'https://example.invalid/a'}};
 const b={...a,evidence:{family:'retailer-direct',view:'retailer',url:'https://example.invalid/b'}};
 const opts={asOf:'2026-12-08',maxAgeDays:30};
 const resolve=(...o)=>resolvePrice(o,opts);
 assert(resolve(a,b).agorot===500&&resolve(a,b).evidence.length===2,'duplicate reports retain evidence');
 assert(resolve(a,{...b,date:'2026-11-24',agorot:100}).agorot===500,'newer verified wins regardless of source');
 assert(resolve(a,{...b,agorot:100}).status==='conflict','same-day disagreement quarantined');
 assert(resolve(a,{...b,agorot:100},{...a,date:'2026-12-06'}).status==='conflict','no older fallback on conflict');
 assert(resolve(a,{...b,date:'2026-12-08',status:'inactive'}).status==='inactive','inactive blocks fallback');
 assert(resolve(a,{...b,status:'failed'}).status==='available','network failure not deletion');
 assert(resolve(a,{...b,date:'2026-12-08',agorot:1.5}).status==='unverified','fractional newer rejected');
 assert(resolve(a,{...b,date:'2026-12-09'}).status==='unverified','future rejected');
 assert(resolve({...a,date:'2026-11-09'}).status==='available'&&resolve({...a,date:'2026-11-08'}).status==='stale','30 day inclusive boundary');
 assert(identity(a)!==identity({...a,channel:'online'})&&identity(a)!==identity({...a,unit:'kg'}),'channel and unit separation');
 assert(identity({...a,code:'7290000066319'})===null,'invalid checksum rejected');
 assert(JSON.stringify(resolve(a,b))===JSON.stringify(resolve(b,a)),'order independent');
 const q={...a,key:identity(a),...resolve(a,b)};
 const views=deriveViews({current:[q]});
 const cart=shadowBasket(views,a.branch,{[a.code]:2,'7290000060880':1});
 assert(cart.totalAgorot===null&&cart.subtotalAgorot===1000&&!cart.complete&&cart.missing.length===1,'partial basket never total');
 assert(views.ranges[a.code].branchCount===1&&views.ranges[a.code].minEvidence.length===2,'range and basket use same identity');
 const kg={...q,unit:'kg',logical:'produce:orange',code:'12'},kg2={...kg,code:'13'};
 const v=deriveViews({current:[kg,kg2]});
 assert(!v.ranges['produce:orange']&&v.ambiguous.length===1,'unapproved alternate produce codes quarantined');
}
test('canonical resolver and shadow views enforce the shared price contract',()=>checkCases((ok,name)=>assert.ok(ok,name)));
test('checked-in observations retain eligible coverage and reproduce every produce range',async()=>{
 const paths={"regional":"dist/data/catalog.json","national":"dist/data/branch-prices.json","retailer":"server/retailer-pricebooks.json","produce":"server/produce-observations.json","directory":"dist/data/branches.json","aliases":"server/produce-aliases.json","ranges":"dist/data/price-ranges.json"};
 const data=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([key,path])=>[key,JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'))])));
 const asOf=data.ranges.coverage.produceGeneratedOn??data.ranges.coverage.generatedOn;
 const shadow=buildCanonicalShadow(data,{asOf});const views=deriveViews(shadow);
 assert.equal(shadow.summary.invalid,0);assert.equal(views.ambiguous.length,0);
 assert.deepEqual(compareProduce(views,data.ranges),[]);
 assert.equal(shadow.current.length,shadow.history.length);
 for(const q of shadow.current.filter(q=>q.status==='available'))assert.ok(q.evidence.length);
});

test('weekly diagnostic counts distinguish unverified prices from explicit inactivity',()=>{
 const branch='a|1|1',asOf='2026-12-09';
 const data={regional:{stores:[]},national:{stores:{}},retailer:{stores:{}},produce:{stores:{}},directory:{stores:[{id:branch,status:'physical'}]},aliases:{}};
 const base={branch,channel:'physical',unit:'package',currency:'ILS',date:asOf,agorot:500,evidence:{family:'over',view:'weekly',url:'https://example.invalid/source'}};
 const events=[{...base,code:'7290000066318',status:'unverified'},{...base,code:'7290000060880',status:'inactive'}];
 const result=buildCanonicalShadow(data,{asOf,extraEvents:events});
 assert.deepEqual(result.summary.byView.weekly,{identities:2,available:0,notAvailable:2});
 assert.deepEqual(result.summary.byViewStatus.weekly,{unverified:1,inactive:1});
 assert.deepEqual(deriveViews(result).ranges,{});
});
