import test from 'node:test';
import assert from 'node:assert/strict';
import {orderLink,orderPrompt,shoppingList} from '../dist/order-prompt.mjs';

test('the short list uses the chosen package and omits duplicate units and checkout details',()=>{
  const key='swap:7290001988114:eggs-l-12';
  const store={selectedSkus:{[key]:'723098308338'},orderUrl:'https://shop.example',prices:{[key]:1234}};
  const list=shoppingList(store,{[key]:2},()=>({name:'ביצים',brand:'א.ב',size:'1 יחידות'}));
  assert.match(list,/12/);
  assert.match(list,/אברהם ביטון/);
  assert.match(list,/2 אריזות/);
  assert.doesNotMatch(list,/1 יחידות|shop\.example|12\.34|Computer Use|723098308338/);
});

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
