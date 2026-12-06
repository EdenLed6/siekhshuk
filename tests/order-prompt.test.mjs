import test from 'node:test';
import assert from 'node:assert/strict';
import {orderLink,orderPrompt} from '../dist/order-prompt.mjs';

test('the prompt describes exact packages and loose weights, quotes observed prices and leaves checkout to the shopper',()=>{
  const id='0012345678905',produce='produce:orange';
  const store={name:'חנות בדיקה',orderUrl:'https://shop.example/order',prices:{[id]:735},minimumAgorot:0,deliveryFeeAgorot:null};
  const products={[id]:{name:'חלב 3%',brand:'תנובה',size:'1 ליטר'},[produce]:{name:'תפוזים בתפזורת',unit:'kg'}};
  const text=orderPrompt(store,'נתיב העשרה',{[id]:2,[produce]:3},key=>products[key]);
  for(const value of ['חנות בדיקה',store.orderUrl,'נתיב העשרה','תנובה','1 ליטר',id,'כמות 2 אריזות','7.35 ₪ לאריזה','תפוזים בתפזורת','כמות 3 ק״ג','אישור מפורש'])assert.ok(text.includes(value),value);
  assert.ok(!text.includes(produce));
  assert.ok(!text.includes('דמי משלוח 0.00'));
  assert.ok(text.includes('מינימום הזמנה 0.00'));
});

test('only an absolute merchant order link and a nonempty cart can produce instructions',()=>{
  for(const url of ['','/api/online','javascript:void(0)','http://shop.example','https://user:pass@shop.example'])assert.equal(orderLink(url),'');
  assert.equal(orderPrompt({coverageUrl:'https://info.example'},'',{one:1},()=>({})),'');
  assert.equal(orderPrompt({orderUrl:'https://shop.example'},'',{},()=>({})),'');
});

test('single packages and merchant names with a definite article read naturally',()=>{
  const s={name:'הסלסילה שלי',orderUrl:'https://shop.example'};
  const text=orderPrompt(s,'',{'0012345678905':1},()=>({name:'חלב'}));
  assert.match(text,/בחנות הסלסילה שלי/);
  assert.match(text,/כמות אריזה אחת/);
});
