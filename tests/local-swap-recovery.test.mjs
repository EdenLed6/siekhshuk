import test from 'node:test';
import assert from 'node:assert/strict';
import {areaPrices,updatePrices,localRows,pendingEstimate} from '../dist/local-search.mjs';
import {familyById,swapKey} from '../dist/equivalents.mjs';

const family='family:eggs-l-12';
const [original,alternate,unused]=familyById(family).ids;
const line=swapKey(original);
const date='2026-12-26',now=new Date(date);
const source=(store,id)=>'https://example.com/'+(store.priceSourceCodes?.[id]||id);
const branch={id:'a',city:'demo',address:'test',status:'physical'};
const area={city:branch.city,mode:'physical'};
function fixture(){
  const stores={a:[original,alternate,unused].map(id=>[id,99,date,source({},id)])};
  const index={stores};
  return {index,state:areaPrices(area,[branch],index,now)};
}
function result(id=line,replace={}){
  return {store:{id:'a',dataMode:'live',prices:{[id]:1200},priceDates:{[id]:date},
    selectedSkus:{[id]:alternate},priceSourceCodes:{[id]:alternate},
    originalQuotes:{[id]:{amount:1450,date,source:source({},original),mode:'live'}},...replace}};
}
const rows=(state,id)=>localRows(state,{id});
test('a live swap returns both evidenced prices to their exact cards, never to other family members',()=>{
  const {state,index}=fixture();
  updatePrices(state,[line],{dataMode:'live',results:[result()]},source,now);
  for(const [id,amount] of [[original,1450],[alternate,1200]]){
    assert.deepEqual(rows(state,id),[{store:branch,amount,date,url:source({},id),saved:false}]);
    assert.equal(state.noQuote.has(id),false);
  }
  assert.deepEqual(rows(state,unused),[]);
  assert.equal(state.noQuote.has(unused),false);
  assert.equal(areaPrices(area,[branch],index,now).prices.size,0);
  assert.equal(pendingEstimate(state,{[line]:1},id=>({id}),now),undefined);
});
test('a family price without the original quote updates only the selected barcode',()=>{
  for(const id of [family,line]){
    const {state}=fixture();
    updatePrices(state,[id],{dataMode:'live',results:[result(id,{originalQuotes:{}})]},source,now);
    assert.equal(rows(state,alternate)[0]?.amount,1200);
    assert.deepEqual(rows(state,original),[]);
    assert.deepEqual(rows(state,unused),[]);
    assert.equal(state.noQuote.size,0);
  }
});
test('failed, incomplete or mismatched responses cannot restore a cached family price',()=>{
  for(const data of [
    {results:[],truncated:true},
    {results:[result()],dataMode:'snapshot'},
    {results:[result(line,{dataMode:'snapshot'})],dataMode:'mixed'},
    {results:[result(line,{priceModes:{[line]:'snapshot'},originalQuotes:{[line]:{amount:950,mode:'snapshot',date,source:source({},original)}}})],dataMode:'mixed'},
    {results:[result(line,{selectedSkus:{[line]:'invalid'}})],dataMode:'live'},
    {results:[result(line,{priceSourceCodes:{[line]:unused}})],dataMode:'live'},
    {results:[result(line,{id:'other'})],dataMode:'live'},
    {results:[result(line,{priceDates:{},originalQuotes:{}})],dataMode:'live'}
  ]){
    const {state,index}=fixture();
    updatePrices(state,[line],data,source,now);
    assert.equal(state.prices.size,0);
    assert.equal(areaPrices(area,[branch],index,now).prices.size,0);
  }
});
test('a separate locked line retains its own evidence even when the same SKU is selected',()=>{
  const {state}=fixture();
  const row=result(line,{prices:{[line]:1200,[alternate]:1200},priceDates:{[line]:date,[alternate]:date}});
  updatePrices(state,[line,alternate],{dataMode:'live',results:[row]},source,now);
  assert.equal(rows(state,alternate).length,1);
  assert.equal(rows(state,alternate)[0].amount,1200);
  assert.equal(rows(state,original)[0].amount,1450);
});

test('build a dated source for the original SKU when its only link is the branch itself',()=>{
  const {state}=fixture();
  const sourceUrl='https://www.over.org.il/api/prices/store/1/7';
  const quoteDate='2026-12-25';
  const row=result(line,{sourceUrl,originalQuotes:{[line]:{amount:1450,date:quoteDate,source:sourceUrl,mode:'live'}}});
  const evidence=(store,key)=>source(store,key)+'?date='+store.priceDates[key];
  updatePrices(state,[line],{dataMode:'live',results:[row]},evidence,now);
  assert.equal(rows(state,original)[0].url,source({},original)+'?date='+quoteDate);
  assert.equal(rows(state,alternate)[0].url,source({},alternate)+'?date='+date);
});
