import test from 'node:test';
import assert from 'node:assert/strict';
import {areaGuide} from '../server/area-services.mjs';
import {guideMarkup} from '../dist/area-guide.mjs';
import {basketEstimate} from '../dist/estimates.mjs';
import {api} from '../server/api.mjs';
import data from '../server/produce-observations.json' with {type:'json'};
import {branchById} from '../server/nearby.mjs';
import {collectProduce} from '../server/produce-prices.mjs';
import aliases from '../server/produce-aliases.json' with {type:'json'};

test('Netiv guide distinguishes local directory contacts, regional menu links and reported-price branches even without a basket',()=>{
  const guide=areaGuide('נתיב העשרה');
  assert.equal(guide.approximate,true);
  assert.ok(guide.stores.length>0);
  assert.ok(guide.kiosks.some(s=>s.local&&s.status==='directory-only'&&!s.items.length));
  assert.ok(guide.kiosks.some(s=>s.status==='menu-permission-review'&&s.sourceUrl));
  assert.ok(guide.kiosks.every(s=>s.items.length===0));
  assert.ok(guide.deliveryOptions.length>0);
  assert.equal(guide.deliveryOptions.filter(s=>s.orderUrl?.includes('rami-levy')).length,1);
  const html=guideMarkup(guide,'both',String,(url,name)=>name,a=>'₪'+a/100);
  for(const word of ['קיוסקים ומכולות','המחירים אינם מוצגים עד לבירור הרשאה','אותר מחירון','משלוחים ליישוב','סניפים קרובים'])assert.ok(html.includes(word));
});

test('an incomplete estimated basket never treats missing prices as free, and same item quantities multiply the range',()=>{
  const ranges={milk:{minAgorot:300,maxAgorot:700},'produce:orange':{minAgorot:590,maxAgorot:1090}};
  assert.deepEqual(basketEstimate([['milk',2],['produce:orange',3]],id=>ranges[id]),{low:2370,high:4670,count:2,complete:true});
  assert.deepEqual(basketEstimate([['milk',1],['missing',1]],id=>ranges[id]),{low:300,high:700,count:1,complete:false});
});

test('a fresh produce estimate is not a physical quote if the branch lacks its own observation',async(t)=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(data.freshness.through+'T12:00:00Z')});
  const city='נתיב העשרה', items={'produce:orange':2}, scope={city,lat:31.573,lon:34.54,searchMode:'radius',radiusKm:30,items};
  const req=headers=>new Request('https://qa.test/api/basket',{method:'POST',body:JSON.stringify(scope),headers});
  const live=await api(req(),async()=>new Response(null,{status:503}));
  assert.equal(live.status,200);
  const failed=await live.json();
  assert.deepEqual(failed.results,[]);
  assert.equal(failed.truncated,true);
  const r=await api(req({'X-Price-Mode':'snapshot'}),assert.fail);
  assert.equal(r.status,200);
  const {results}=await r.json();assert.ok(results.length>0);
  for(const row of results){
    const saved=data.stores[row.store.id]?.['produce:orange'];assert.ok(saved);
    assert.equal(row.totalAgorot,2*saved.agorot);assert.equal(row.store.priceModes['produce:orange'],'snapshot');
    assert.ok(branchById.has(row.store.id));
  }
});

test('a chain-local weighted code cannot attribute an observation to a different branch',async()=>{
  const id='produce:orange', chain='shufersal:shufersal', branch=branchById.get('shufersal:shufersal|2|229');
  const store={...branch,prices:{}};const stores=new Map([[store.id,store]]);
  const code=aliases[id][chain][0];const observed=[];
  await collectProduce(stores,[id],async()=>[
    {chain,sub_chain_id:'2',store_id:'10',item_code_bare:code},
    {chain:'wrong',sub_chain_id:'2',store_id:'229',item_code_bare:code,as_of:'2026-11-24'},
    {chain,sub_chain_id:'2',store_id:'229',item_code_bare:code,as_of:'2026-11-24'}
  ],fetch,(s,k,row)=>{observed.push([s.id,k]);s.prices[k]=799;});
  assert.deepEqual(observed,[[branch.id,id]]);
  assert.equal(store.priceSourceCodes[id],code);
});

test('an unregistered produce key cannot be requested from the basket API',async()=>{
  const r=await api(new Request('https://qa.test/api/basket?'+new URLSearchParams({city:'חיפה',items:JSON.stringify({'produce:made-up':1})})),async()=>{throw Error('unexpected');});
  assert.equal(r.status,400);
});


test('different verified produce codes can compete at the same branch while conflicting quotes for one code are excluded',async t=>{
  // A valid daily publication may have fewer than three codes per chain.
  const id='produce:test-citrus', chain='test:grocer';
  assert.equal(Object.hasOwn(aliases,id),false);
  aliases[id]={[chain]:['00101','102','103']};
  t.after(()=>{delete aliases[id];});
  const [one,two,three]=['101','102','103'];
  const store={id:chain+'|2|7',prices:{}};
  const row=(code,agorot,date='2026-11-24')=>({chain,sub_chain_id:'2',store_id:'7',item_code_bare:code,agorot,as_of:date});
  const result=await collectProduce(new Map([[store.id,store]]),[id],async()=>[
    row(one,400),row(one,390),row(two,290,'2026-11-23'),row(two,750),row(three,650)
  ],fetch,(probe,id,record)=>{probe.prices[id]=record.agorot;});
  assert.equal(result.failed,false);
  assert.equal(store.prices[id],650);
  assert.equal(store.priceSourceCodes[id],three);
  assert.equal(store.priceDates[id],'2026-11-24');
});
