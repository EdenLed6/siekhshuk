import test from 'node:test';
import assert from 'node:assert/strict';
import {collectPhysical} from '../server/physical-prices.mjs';
import {areaPrices} from '../dist/local-search.mjs';
import {localOffers,packLocal} from '../scripts/local-offers.mjs';
import {weeklyIndex} from '../scripts/weekly-index.mjs';
import {weeklyImpact} from '../scripts/price-coverage-gap.mjs';

const id='test:chain|1|123',code='70450113285',day=new Date().toISOString().slice(0,10);
const branch={id,status:'physical',city:'A',address:'1',chainId:'test:chain',storeId:'123'};
function fixture(){
  return {branches:{stores:[{...branch}]},assortment:{rows:[['0'+code,'Milk']]},
    observations:{codes:[],stores:{}},books:{codes:[],stores:{}},
    ranges:{coverage:{fullChainArchives:['test:chain']},stores:[id],dates:[day],rows:{[code]:[800,800,1,0,0,1,0,0]},
      weeklyOffers:{codes:[code],stores:{[id]:[0,800,day]}}}};
}

test('weekly rows resolve identically in the packed local search and saved basket, never over a live response',async()=>{
  const data=fixture(),weekly=weeklyIndex(data);
  const offers=localOffers({...data,weekly});
  assert.deepEqual(weeklyImpact(offers,weekly),{addedOffers:1,branches:1,barcodes:1,newlyCovered:1});
  offers.stores.other=[[code,900,day,'https://retailer.test/']];
  assert.equal(weeklyImpact(offers,weekly).newlyCovered,0);
  const index=JSON.parse(packLocal(localOffers({...data,weekly})));
  assert.equal(index.sources.length,0);
  const [quote]=areaPrices({city:'A'},[branch],index).prices.get(code);
  assert.deepEqual(Object.fromEntries(new URL(quote.url).searchParams),
    {chain:'test:chain',sub_chain_id:'1',store_id:'123',item_code:code,date:day});
  async function compare(snapshot,market){
    const store={...branch,prices:{}};
    await collectPhysical(new Map([[id,store]]),[{filters:{city:'A'},codes:[code]}],
      new Map([[code,'0'+code]]),market,()=>{},undefined,snapshot,weekly);
    return store;
  }
  const s=await compare(true);
  assert.equal(s.prices['0'+code],quote.amount);
  assert.equal(s.priceSourceUrls['0'+code],quote.url);
  assert.equal(s.priceDates['0'+code],day);
  assert.equal(s.dataMode,'snapshot');
  const failed=await compare(false,async()=>{throw Error('offline')});
  assert.deepEqual(failed.prices,{});
  assert.equal(failed.priceModes,undefined);
  for(const rows of [[],[{chain:'test:chain',sub_chain_id:'1',store_id:'123',item_code_bare:code}]]){
    assert.deepEqual((await compare(false,async()=>rows)).prices,{});
  }
});

test('complete branch exports can extend coverage without borrowing an interrupted national range',()=>{
  const data=fixture(),{ranges}=data;
  ranges.stores=[];ranges.rows={};ranges.coverage.fullChainArchives=['missing'];
  const evidence=ranges.weeklyOffers.evidence={fullChainArchives:['test:chain'],rows:{[code]:[700,900,day,day]}};
  assert.deepEqual(weeklyIndex(data).stores[id],[0,800,day]);
  evidence.fullChainArchives=['missing'];
  assert.deepEqual(weeklyIndex(data).stores,{});
  evidence.fullChainArchives=['test:chain'];
  data.branches.stores[0].retainedAsOf=day;
  assert.deepEqual(weeklyIndex(data).stores,{});
  delete data.branches.stores[0].retainedAsOf;
  ranges.rows[code]=[800,800,1,0,0,1,0,0];ranges.stores=[id];
  delete evidence.rows[code];
  assert.deepEqual(weeklyIndex(data).stores,{});
  evidence.rows[code]=[900,950,day,day];
  assert.deepEqual(weeklyIndex(data).stores,{});
});

test('no weekly substitution after withdrawal, directory change, stale date, incomplete export or conflicting evidence',()=>{
  for(const change of [
    d=>d.books.stores[id]={withheld:{[code]:day}},
    d=>d.branches.stores[0].status='delivery',
    d=>d.branches.stores[0].retainedAsOf=day,
    d=>d.assortment.preserved=[[d.assortment.rows[0],day,'changed']],
    d=>d.ranges.coverage.fullChainArchives=[],
    d=>delete d.ranges.rows[code],
    d=>d.ranges.weeklyOffers.stores[id][1]=801,
    d=>d.ranges.weeklyOffers.stores[id].push(0,801,day),
    d=>d.ranges.weeklyOffers.stores[id][2]=d.ranges.dates[0]='2001-01-01',
    d=>d.ranges.weeklyOffers.stores[id][2]=d.ranges.dates[0]='2999-01-01'
  ]){
    const data=fixture();
    change(data);
    assert.deepEqual(weeklyIndex(data).stores,{});
  }
});
