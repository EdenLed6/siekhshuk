import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bestTwoStores,bestTwoStoresAsync} from '../dist/split.mjs';
import {distanceKm} from '../dist/compare.mjs';

const store = (id,prices,extra={}) => ({id,prices,...extra});

test('nearby split filters pairs before optimizing; radius is between branches, inclusive and unrounded',async()=>{
  const a=store('a',{x:500},{lat:32,lon:34.8});
  const b=store('b',{y:300},{lat:32.006,lon:34.8});
  const c=store('c',{y:200},{lat:32.0092,lon:34.8});
  const basket={x:1,y:2},signal=new AbortController().signal;
  const stores=[a,b,c,store('unknown',{y:1}),store('invalid',{x:1},{lat:null,lon:34.8})];
  for(const [radius,total] of [[.5,null],[distanceKm(a,b),1100],[1,1100],[1.5,900]]){
    const plan=bestTwoStores(stores,basket,radius);
    assert.equal(plan?.totalAgorot??null,total);
    if(plan)verifyTotals(plan,basket);
    assert.deepEqual(await bestTwoStoresAsync(stores,basket,signal,radius),plan);
  }
  for(const radius of [0,-1,null,NaN,Infinity,'1'])assert.equal(bestTwoStores(stores,basket,radius),null);
  assert.equal(bestTwoStores([a,c],basket,1),null);
  assert.equal(bestTwoStores([a,b,{...c,prices:b.prices}],basket,1).tieCount,1);
});

function verifyTotals(plan,basket) {
  const delivered = {};
  assert.equal(new Set(plan.stops.map(s=>s.store.id)).size,2);
  let total = 0;
  for (const stop of plan.stops) {
    const lines = stop.lines;
    assert.ok(lines.length>0);
    assert.equal(new Set(lines.map(l=>l.id)).size,lines.length);
    assert.equal(lines.reduce((sum,l)=>sum+l.lineAgorot,0),stop.subtotalAgorot);
    for (const line of lines) {
      assert.ok(Number.isInteger(line.quantity) && line.quantity>0);
      assert.equal(line.unitAgorot,stop.store.prices[line.id]);
      assert.equal(line.lineAgorot,line.quantity*line.unitAgorot);
      delivered[line.id] = (delivered[line.id] || 0)+line.quantity;
    }
    total+=stop.subtotalAgorot;
  }
  assert.deepEqual(delivered,basket);
  assert.equal(plan.totalAgorot,total);
}

test('שני סניפים משלימים מכסים את כל הכמויות; הפיצול כולל שורות ומחיר לכל עצירה',()=>{
  const basket={small:2,large:1,coffee:1};
  const plan=bestTwoStores([store('a',{small:255,coffee:1100}),store('b',{large:310,coffee:1050})],basket);
  verifyTotals(plan,basket);
  assert.equal(plan.totalAgorot,1870);
  assert.deepEqual(plan.stops.map(s=>s.subtotalAgorot),[510,1360]);
});

test('מחיר תקף נדרש לכל ברקוד; שלוש חנויות, כפל סניף וחנות אונליין אינם מקיימים פיצול פיזי',()=>{
  const stores=[store('a',{small:100}),store('b',{large:200}),store('c',{milk:300}),store('d',{small:1,large:1,milk:1},{channel:'online'})];
  assert.equal(bestTwoStores(stores,{small:1,large:1,milk:1}),null);
  assert.equal(bestTwoStores([store('a',{small:100}),store('a',{large:100})],{small:1,large:1}),null);
  assert.equal(bestTwoStores([store('a',{small:100}),store('b',{small:0})],{small:2}),null);
  assert.equal(bestTwoStores(stores,{small:1}),null);
  assert.equal(bestTwoStores(stores,{}),null);
});

test('כאשר כל יחידה זולה בסניף אחד, ההצעה מחייבת קנייה אמיתית גם בשני ועשויה לעלות יותר',()=>{
  const basket={x:3,y:1};
  const plan=bestTwoStores([store('a',{x:100,y:200}),store('b',{x:120,y:300})],basket);
  verifyTotals(plan,basket);
  assert.equal(plan.totalAgorot,520);
  assert.deepEqual(plan.stops[1].lines,[{id:'x',quantity:1,unitAgorot:120,lineAgorot:120}]);
  const repeated=bestTwoStores([store('a',{x:100}),store('b',{x:120})],{x:4});
  verifyTotals(repeated,{x:4});
  assert.equal(repeated.totalAgorot,420);
});

test('שוויון במסלולי פיצול נספר לפי צמדי סניפים ומתקבלת הצעה עקבית בלי תלות בסדר הקלט',()=>{
  const stores=['c','a','b'].map(id=>store(id,{x:111,y:250}));
  const basket={x:1,y:1};
  const plan=bestTwoStores(stores,basket);
  verifyTotals(plan,basket);
  assert.equal(plan.tieCount,3);
  assert.deepEqual(plan.stops.map(s=>s.store.id),['a','b']);
  assert.deepEqual(plan,bestTwoStores(stores.reverse(),basket));
});

test('האלגוריתם מניב את המינימום של כל שיוכי היחידות החוקיים בהשוואה עצמאית',async()=>{
  const basket={x:2,y:1,z:1};
  let state=1713;
  function random() {state=(Math.imul(state,1664525)+1013904223)>>>0;return state;}
  for(let scenario=0;scenario<150;scenario++) {
    const stores=Array.from({length:4},(_,i)=>{
      const prices={};
      for(const id of Object.keys(basket)) {const n=random()%6;if(n)prices[id]=100+n*25;}
      return store('branch'+i,prices);
    });
    let min=Infinity;
    for (let first=0;first<stores.length;first++) for(let second=first+1;second<stores.length;second++) {
      const units=['x','x','y','z'];
      // Exclude the two assignments where every unit goes to the same branch.
      for(let mask=1;mask<2**units.length-1;mask++) {
        let cost=0;
        for(let u=0;u<units.length;u++) {
          const owner=(mask&(1<<u))?first:second;
          cost+=stores[owner].prices[units[u]]??Infinity;
        }
        min=Math.min(cost,min);
      }
    }
    const plan=bestTwoStores(stores,basket);
    assert.equal(plan?.totalAgorot??Infinity,min);
    if (plan) verifyTotals(plan,basket);
    if(scenario===0)assert.deepEqual(await bestTwoStoresAsync(stores,basket,new AbortController().signal),plan);
  }
});

test('חישוב בדפדפן ניתן לביטול אם הקונה משנה סל או סוגרת את האפשרות',async()=>{
  const controller=new AbortController();controller.abort();
  const stores=[store('a',{x:50}),store('b',{x:50})];
  assert.equal(await bestTwoStoresAsync(stores,{x:2},controller.signal),null);
});
