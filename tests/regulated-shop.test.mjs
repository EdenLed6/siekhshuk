import test from 'node:test';
import assert from 'node:assert/strict';
import {regulatedPrice,reviewedGoods,checkRates} from '../dist/regulated-shop.mjs';
const at='2026-12-26';
const milk={id:'7290004131074',name:'חלב טרי 3% מהדרין',size:'1 ליטר',brand:'תנובה'};
test('regulated prices use only reviewed packs and their published price, never a store quote',()=>{
  assert.equal(regulatedPrice(milk,at).agorot,735);
  assert.equal(regulatedPrice(milk,at).eilat,623);
  for(const patch of [{id:'1111111111111'},{name:'חלב נטול לקטוז 3%'},{size:'2 ליטר'},{brand:'אחר'},{review:'changed'}])
    assert.equal(regulatedPrice({...milk,...patch},at),undefined);
  assert.equal(regulatedPrice(milk,'2026-04-30'),undefined);
  assert.equal(regulatedPrice(milk,'2027-03-01'),undefined);
  assert.equal(regulatedPrice({...milk,id:'7290000042367'},at),undefined);
  assert.ok(reviewedGoods.length>=20);
  for(const [id,name,size,brand] of reviewedGoods)assert.ok(regulatedPrice({id,name,size,brand},at),id);
});
test('regulatory checks report removed records and invalid upstream data',()=>{
  assert.throws(()=>checkRates([],at),/missing/);
  assert.throws(()=>checkRates(null,at));
});
