// Independent oracle: enumerate every possible assignment of individual packages to each physical pair.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bestTwoStores} from '../dist/split.mjs';

function exhaustive(stores,basket) {
  const units=Object.entries(basket).flatMap(([id,qty])=>Array(qty).fill(id));
  let best=Infinity;
  for(let i=0;i<stores.length;i++)for(let j=i+1;j<stores.length;j++){
    if(stores[i].id===stores[j].id||[stores[i],stores[j]].some(s=>s.channel==='online'))continue;
    for(let mask=1;mask<2**units.length-1;mask++){
      const prices=units.map((id,k)=>(mask&(1<<k)?stores[i]:stores[j]).prices[id]);
      if(prices.every(p=>Number.isSafeInteger(p)&&p>0))best=Math.min(best,prices.reduce((a,b)=>a+b,0));
    }
  }
  return best===Infinity?null:best;
}
test('96 סלים נבדקים נגד כל חלוקה אפשרית של כל יחידה לכל זוג סניפים פיזיים',()=>{
  let state=441001;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  for(let n=0;n<96;n++){
    const basket={A:1+Math.floor(random()*2),B:1+Math.floor(random()*2),C:1+Math.floor(random()*2)};
    const stores=Array.from({length:5},(_,i)=>({id:String(i),prices:Object.fromEntries(Object.keys(basket).filter(()=>random()>.36).map(id=>[id,1+Math.floor(random()*5)*77]))}));
    const plan=bestTwoStores(stores,basket),expected=exhaustive(stores,basket);
    assert.equal(plan?.totalAgorot??null,expected);
    if(!plan)continue;
    const purchased={};
    assert.equal(new Set(plan.stops.map(s=>s.store.id)).size,2);
    for(const stop of plan.stops){
      assert.ok(stop.lines.length);
      assert.equal(stop.lines.reduce((t,line)=>t+line.lineAgorot,0),stop.subtotalAgorot);
      for(const line of stop.lines){
        assert.ok(line.quantity>0);
        assert.equal(stop.store.prices[line.id]*line.quantity,line.lineAgorot);
        purchased[line.id]=(purchased[line.id]||0)+line.quantity;
      }
    }
    assert.deepEqual(purchased,basket);
  }
});
