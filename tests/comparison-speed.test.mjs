import test from 'node:test';
import assert from 'node:assert/strict';
import {api,onlineBasket} from '../server/api.mjs';
import {collectPhysical} from '../server/physical-prices.mjs';

const city='עיר בדיקת השוואה';
const codes=Array.from({length:40},(_,i)=>{
  const prefix='776'+String(i).padStart(9,'0');
  const sum=[...prefix].reduce((n,v,k)=>n+Number(v)*(k%2?3:1),0);
  return prefix+(10-sum%10)%10;
});
const items=Object.fromEntries(codes.map(code=>[code,1]));

test('stalled channels return a retry signal and an explicit retry retains the full time budget',async t=>{
  const requested=[];
  const native=AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal,'timeout',ms=>{
    const signal=native(ms);
    requested.push({signal,ms});
    return signal;
  });
  for (const extended of [false,true]){
    const seen=[];
    const req=new Request('https://example.org/api/basket',{method:'POST',
      headers:extended?{'X-Price-Wait':'extended'}:{},
      body:JSON.stringify({city:'Timeout fixture',items})});
    const response=await api(req,async(url,options)=>{
      seen.push(requested.find(x=>x.signal===options.signal).ms);
      throw new DOMException('Deadline','TimeoutError');
    });
    assert.equal(response.status,503);
    assert.equal(response.headers.get('X-Price-Retry'),extended?null:'extended');
    assert.equal(seen.length,1);
    assert.ok(extended?seen[0]===18000:seen[0]>0&&seen[0]<=6500);
  }
});
const venue=(chainId,storeId)=>({chainId,subChainId:'1',storeId:String(storeId),name:'Venue '+storeId,cities:[city]});
const row=(s,code)=>({chain:s.chainId,sub_chain_id:s.subChainId,store_id:s.storeId,item_code_bare:code,
  item_price:Number(s.storeId),is_current:true,is_weighted:'0',as_of:'2026-12-01',item_status:'1'});

// All requests started in the same event loop turn complete together. No clock thresholds.
function measuredFeed(stores) {
  const stats={requests:0,rounds:0,peak:0};
  let pending, active=0;
  async function fetcher(url) {
    if(url.pathname.endsWith('/stores'))return Response.json({stores:stores.map(s=>({
      chain:s.chainId,sub_chain_id:s.subChainId,store_id:s.storeId,store_name:s.name,
      chain_name:s.chainId,city_name:city,city_code:9010,store_type:'1',address:'Street 1'
    })),city_code:9010,truncated:false});
    stats.requests++;
    stats.peak=Math.max(stats.peak,++active);
    if(!pending) {
      stats.rounds++;
      pending=new Promise(resolve=>setImmediate(()=>{pending=null;resolve();}));
    }
    await pending;
    active--;
    const ids=url.searchParams.get('store_id')?.split(',');
    const selected=ids?stores.filter(s=>s.chainId===url.searchParams.get('chain')&&ids.includes(s.storeId)):stores;
    const requested=url.searchParams.get('item_code').split(',');
    const rows=selected.flatMap(s=>requested.map(code=>row(s,code)));
    const offset=Number(url.searchParams.get('offset'));
    return Response.json({rows:rows.slice(offset,offset+1000),has_more:rows.length>offset+1000});
  }
  return {fetcher,stats};
}

function checkResults(body,count) {
  assert.equal(body.results.length,count);
  assert.equal(body.truncated,false);
  for(const result of body.results){
    assert.equal(result.complete,true);
    assert.equal(result.totalAgorot,Number(result.store.id.split('|')[2])*100*codes.length);
  }
}

test('forty items at eleven online venues across three chains fit in one price round', async t=>{
  const stores=Array.from({length:11},(_,i)=>venue(i<9?'multi':'single'+i,i+1));
  const {fetcher,stats}=measuredFeed(stores);
  const body=await (await onlineBasket(city,items,fetcher,{stores})).json();
  checkResults(body,stores.length);
  t.diagnostic(JSON.stringify(stats));
  assert.deepEqual(stats,{requests:3,rounds:1,peak:3});
});

test('forty products in a city with 25 branches fit in one price round',async t=>{
  const stores=Array.from({length:25},(_,i)=>venue('city-market',i+1));
  const {fetcher,stats}=measuredFeed(stores);
  const req=new Request('https://example.org/api/basket',{method:'POST',body:JSON.stringify({city,items})});
  const body=await (await api(req,fetcher)).json();
  checkResults(body,stores.length);
  t.diagnostic(JSON.stringify(stats));
  assert.deepEqual(stats,{requests:2,rounds:1,peak:2});
});

test('a city batch rejected for size reverts to groups of four, isolating one bad code',async()=>{
  const store={id:'small|1|1',prices:{}};
  const requested=codes.slice(0,12);
  const calls=[];
  const market=async (filters,subset)=>{
    calls.push(subset.length);
    if(subset.length>4)throw Object.assign(Error('Request too large'),{status:414});
    if(subset.includes(requested[0]))throw Error('Source unavailable');
    return subset.map(code=>row(venue('small',1),code));
  };
  const result=await collectPhysical(new Map([[store.id,store]]),[{filters:{city},codes:requested}],
    new Map(requested.map(x=>[x,x])),market,(s,id)=>{s.prices[id]=100;});
  assert.deepEqual(calls,[12,4,4,4]);
  assert.deepEqual(Object.keys(store.prices),requested.slice(4));
  assert.equal(result.unavailable,1);
  assert.equal(result.sourceDown,false);
});

test('a stalled venue does not hold up the next free slot',async()=>{
  const stores=Array.from({length:5},(_,i)=>venue('slow'+i,i+1));
  const started=[];
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const pending=onlineBasket(city,{[codes[0]]:1},async url=>{
    const id=Number(url.searchParams.get('store_id'));
    started.push(id);
    if(id===1)await gate;
    return Response.json({rows:[row(stores[id-1],codes[0])],has_more:false});
  },{stores});
  await new Promise(resolve=>setImmediate(resolve));
  const beforeRelease=[...started];
  release();
  assert.equal((await (await pending).json()).results.length,5);
  assert.deepEqual(beforeRelease,[1,2,3,4,5]);
});

test('paged online prices isolate store, subchain, conflicts and unrelated rows',async()=>{
  const a=venue('pages',1), b=venue('pages',2);
  const calls=[];
  const fetcher=async url=>{
    const offset=url.searchParams.get('offset');
    calls.push([url.searchParams.get('store_id'),offset]);
    if(offset==='0')return Response.json({rows:[row(a,codes[0]),row(a,codes[1])],has_more:true});
    return Response.json({rows:[row(b,codes[1]),{...row(a,codes[1]),item_price:7},
      {...row(b,codes[0]),sub_chain_id:'2'},row(venue('pages',3),codes[0])],has_more:false});
  };
  const body=await (await onlineBasket(city,{[codes[0]]:1,[codes[1]]:1},fetcher,{stores:[a,b]})).json();
  assert.deepEqual(calls,[['1,2','0'],['1,2','1000']]);
  assert.deepEqual(body.results.map(r=>r.store.prices),[{[codes[0]]:100},{[codes[1]]:200}]);
});

test('failed group falls back once per venue while a rate limit never fans out',async()=>{
  for(const status of [400,429]){
    const a=venue('failure'+status,1), b=venue('failure'+status,2);
    b.prices={[codes[0]]:77};b.asOf='2026-12-01';
    const calls=[];
    const fetcher=async url=>{
      const ids=url.searchParams.get('store_id');
      calls.push(ids);
      if(ids==='1')return Response.json({rows:[row(a,codes[0])],has_more:false});
      return new Response(null,{status});
    };
    const body=await (await onlineBasket(city,{[codes[0]]:1},fetcher,{stores:[a,b]})).json();
    assert.deepEqual(calls,status===400?['1,2','1','2']:['1,2']);
    assert.deepEqual(body.unavailableStores,status===400?[b.name]:[a.name,b.name]);
    assert.deepEqual(body.results.map(r=>r.totalAgorot),status===400?[77,100]:[77]);
  }
});
