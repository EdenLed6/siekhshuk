import test from 'node:test';
import assert from 'node:assert/strict';
import {onlineBasket} from '../server/api.mjs';
import {onlineDirectory} from '../server/online-directory.mjs';
import {deliveryOptionsFor} from '../server/online-local.mjs';
import {onlineCosts} from '../dist/online.mjs';

const city='רמת גן', code='7290000066318';
const store={chainId:'qa',storeId:'1',subChainId:'1',cities:[city],name:'Shop',pricebookScope:'delivery',
  orderUrl:'https://example.org/shop',coverageUrl:'https://example.org/coverage',minimumAgorot:0,deliveryFeeAgorot:0};
const feed=async()=>Response.json({rows:[{chain:'qa',sub_chain_id:'1',store_id:'1',item_code_bare:code,
  item_price:5,is_current:true,is_weighted:'0',item_status:'1',as_of:'2026-11-24'}],has_more:false});

test('invalid costs cannot turn an item subtotal into a delivery total',async()=>{
  for(const [values,expected] of [
    [{deliveryFeeAgorot:-500},null],[{minimumAgorot:-1},null],[{deliveryFeeAgorot:0.1},null],
    [{deliveryFeeAgorot:Number.MAX_SAFE_INTEGER},null],[{deliveryFeeAgorot:null,standardFeeAgorot:0},null],
    [{minimumAgorot:0,deliveryFeeAgorot:0},500],[{minimumAgorot:500,deliveryFeeAgorot:200},700],
  ]){
    const result=await onlineBasket(city,{[code]:1},feed,{stores:[{...store,...values}]});
    const [row]=(await result.json()).results;
    assert.equal(row.totalAgorot,500);
    assert.equal(row.deliveryTotalAgorot,expected,JSON.stringify(values));
    assert.equal(onlineCosts(row).deliveredTotal,expected);
    if(values.deliveryFeeAgorot<0)assert.equal(row.store.deliveryFeeAgorot,null);
    if(values.minimumAgorot<0)assert.equal(row.store.minimumAgorot,null);
  }
});

test('unpriced providers and the ordering directory distinguish unknown fees from explicit zero',()=>{
  for(const amount of [-1,0,0.5,'0',null]){
    const expected=amount===0?0:null;
    const provider={...store,id:'local',coverageNote:'Local',feesByCity:{[city]:amount},maxFeesByCity:{[city]:amount},
      minimumAgorot:amount,standardFeeAgorot:amount,pricebookScope:'unpriced'};
    const [option]=deliveryOptionsFor(city,null,{providers:[provider]});
    assert.equal(option.minimumAgorot,expected);
    assert.equal(option.deliveryFeeAgorot,expected);
    assert.equal(option.maximumDeliveryFeeAgorot,expected);
    const [site]=onlineDirectory({stores:[]},[provider]);
    assert.equal(site.publishedMinimumAgorot,expected);
    assert.equal(site.publishedDeliveryFeeAgorot,expected);
    assert.equal(site.cityFees[city]??null,expected);
  }
});
