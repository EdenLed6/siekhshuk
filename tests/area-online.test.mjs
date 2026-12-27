import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onlineAreaPrices,onlineRows,updateOnlinePrices} from '../dist/area-online.mjs';
import {publicOnlinePricebooks} from '../server/public-online-data.mjs';

const now=new Date('2026-12-27T10:00:00Z'),p={id:'00012345678'},scope={city:'תל אביב-יפו',mode:'both'};
const ring=[[34.71,32.01],[34.88,32.01],[34.88,32.15],[34.71,32.15],[34.71,32.01]];
const polygon={type:'Polygon',coordinates:[ring]};
const book={chainId:'vendor',subChainId:'0',storeId:'1',name:'Delivery',pricebookScope:'delivery',
  cities:[scope.city],coverageUrl:'https://example.org/coverage',priceSourceUrl:'https://example.org/price',
  asOf:'2026-12-26',prices:{'12345678':600}};
const venue={...book,pricebookScope:'venue',storeId:'2',deliveryArea:polygon,prices:{'12345678':950}};
const from=(stores,area=scope)=>onlineRows(onlineAreaPrices(area,{stores},now),p);
test('only city-listed delivery books are used without an explicit point, no reference or physical-only leakage',()=>{
  const books=[book,venue,{...book,storeId:'3',cities:['חיפה']},{...book,pricebookScope:'reference',storeId:'4'}];
  const rows=from(books,{...scope,settlementAnchor:{lat:31,lon:34}});
  assert.deepEqual(rows.map(r=>r.amount),[600,950]);
  assert.ok(rows.every(r=>r.store.channel==='online'&&r.store.coverageMatch==='city'&&r.saved&&r.url===book.priceSourceUrl));
  assert.deepEqual(from(books,{...scope,mode:'physical'}),[]);
  assert.deepEqual(from(books,{...scope,city:''}),[]);
  assert.deepEqual(from(books,{...scope,mode:'online'}).map(r=>r.amount),[600,950]);
});
test('a selected point needs a published delivery polygon and excludes boundaries, holes and city-only coverage',()=>{
  const area={...scope,position:{lat:32.09,lon:34.78}};
  const hole=[[34.76,32.07],[34.8,32.07],[34.8,32.12],[34.76,32.12],[34.76,32.07]];
  const rows=from([book,venue,{...venue,storeId:'3',deliveryArea:{...polygon,coordinates:[ring,hole]}}],area);
  assert.deepEqual(rows.map(r=>r.amount),[950]);
  assert.equal(rows[0].store.coverageMatch,'published-area');
  for(const lon of [34.71,34.9,NaN])assert.deepEqual(from([book,venue],{...area,position:{lat:32.09,lon}}),[]);
});
test('evidence, freshness, identity, permission and review gates apply to saved online prices',()=>{
  for(const change of [{coverageUrl:''},{priceSourceUrl:''},{asOf:'2026-12-28'},{asOf:'2026-10-01'},
    {pricebookScope:'checkout-snapshot'},{pricebookScope:'unknown'},{storeId:''},{prices:{'12345678':-1}},
    {prices:{'12345678':600.4}},{prices:{'12345678':600,'012345678':700}}]){
    assert.deepEqual(from([{...book,...change}]),[],JSON.stringify(change));
  }
  const state=onlineAreaPrices(scope,{stores:[book]},now);
  assert.deepEqual(onlineRows(state,{...p,review:'changed'}),[]);
  assert.equal(from([{...book,pricebookScope:'checkout-snapshot',collectionPermission:'approved'}]).length,1);
});
test('live prices replace saved ones only for eligible venues and a change of area cannot revive a superseded quote',()=>{
  const session={},data={stores:[book,venue]};
  const state=onlineAreaPrices(scope,data,now,session);
  const live={id:'vendor|0|1',channel:'online',dataMode:'live',coverageMatch:'city',prices:{[p.id]:720},priceDates:{[p.id]:book.asOf}};
  const quote=()=>book.priceSourceUrl;
  updateOnlinePrices(state,[p.id],{dataMode:'live',results:[{store:live},{store:{...live,id:'x|0|2'}}]},quote,now);
  assert.deepEqual(onlineRows(state,p).map(r=>r.amount),[720]);
  updateOnlinePrices(state,[p.id],{dataMode:'live',results:[]},quote,now);
  assert.deepEqual(onlineRows(state,p),[]);
  assert.deepEqual(onlineRows(onlineAreaPrices(scope,data,now,session),p),[]);
  assert.equal(onlineRows(onlineAreaPrices(scope,data,now,{}),p).length,2);
});
test('real public delivery directory, if present, never admits reference or restricted checkout books',()=>{
  const books=publicOnlinePricebooks();
  const catalog=onlineAreaPrices(scope,books);
  for(const store of catalog.stores.values()){
    assert.notEqual(store.pricebookScope,'reference');
    if(store.pricebookScope==='checkout-snapshot')assert.equal(store.collectionPermission,'approved');
  }
});
test('missing books fail closed and duplicate identities cannot supply arbitrary endpoints',()=>{
  for(const data of [null,{}, {stores:null}, {stores:[{...book,cities:'תל אביב-יפו'}]}]){
    assert.deepEqual(onlineRows(onlineAreaPrices(scope,data,now),p),[]);
  }
  assert.deepEqual(from([book,{...book,prices:{'12345678':50}}]),[]);
});
test('a new session view may not promote a city-only or other-channel live price at a precise point',()=>{
  const state=onlineAreaPrices({...scope,position:{lat:32.09,lon:34.78}},{stores:[venue]},now);
  const live={id:'vendor|0|2',channel:'online',dataMode:'live',coverageMatch:'city',prices:{[p.id]:720},priceDates:{[p.id]:book.asOf}};
  updateOnlinePrices(state,[p.id],{dataMode:'live',results:[{store:live},{store:{...live,channel:'physical',coverageMatch:'published-area'}}]},()=>book.priceSourceUrl,now);
  assert.deepEqual(onlineRows(state,p),[]);
});
