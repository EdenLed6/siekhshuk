import test from 'node:test';
import assert from 'node:assert/strict';
import {artworkIdentity,summarizeReview,checkConflict} from '../scripts/visual-review.mjs';
import {productVisual} from '../dist/product-visuals.mjs';
test('audit compares graphics across different labels, catches wrong imagery and accepts banana',()=>{
 const banana={id:'001',name:'בננה',size:'150 גרם'};
 const fingerprint=p=>artworkIdentity(p,productVisual(p));
 assert.equal(fingerprint(banana),fingerprint({...banana,id:'002',size:'500 גרם'}));
 const rows=[banana,{...banana,id:'003'}].map(p=>({department:'fruit',artwork:fingerprint(p),status:'generic'}));
 assert.equal(summarizeReview(rows).singleUse,0);
 assert.equal(rows[0].usedBy,2);
 for(const name of ['נטיפי שוקולד','במבה נוגט','ביסלי בצל'])assert.equal(checkConflict({name},'chips'),'chip-conflict');
 assert.equal(checkConflict({name:'רצועות שעווה'},'cosmetics'),'wax-conflict');
 assert.equal(checkConflict({name:'תפוציפס'},'chips'),'');
});
