import test from 'node:test';
import assert from 'node:assert/strict';
import {illustrationFacts,drawDetails} from '../dist/pack-details.mjs';
test('product artwork varies with stated contents, never with a barcode or an ambiguous size',()=>{
 const product={id:'100001',name:'משקה תפוז גזר',size:'250 מיליליטר'};
 const visual={category:'drinks',key:'juice'};
 const facts=illustrationFacts(product,visual);
 assert.equal(facts.size,'250 ml');
 assert.equal(facts.motif,'orange');
 assert.deepEqual(illustrationFacts({...product,id:'114441'},visual),facts);
 assert.ok(drawDetails(facts).includes('svg'));
 assert.equal(illustrationFacts({...product,size:'1 יחידות'},visual).size,'');
 assert.equal(illustrationFacts({...product,name:'משקה תפוז 330 מ"ל'},visual).size,'');
 assert.equal(illustrationFacts({...product,choices:[product,{}]},visual),null);
 assert.equal(illustrationFacts({...product,review:'previous'},visual),null);
 assert.equal(illustrationFacts(product,{...visual,pack:'reviewed'}),null);
 assert.equal(illustrationFacts({...product,size:'12<script>'},visual).size,'');
 assert.equal(illustrationFacts({...product,name:'שתייה ללא תפוזים'},visual).motif,'');
 assert.equal(illustrationFacts({...product,name:'תפוז',size:'50 גרם'},{...visual,category:'smoking'}),null);
});
test('multipacks need explicit evidence and a matching total',()=>{
 const v={category:'snacks',key:'form-pack'};
 assert.equal(illustrationFacts({name:'ופלים 5*20 גרם',size:'100 גרם'},v).size,'5×20 g');
 assert.equal(illustrationFacts({name:'ופלים 5*20 גרם',size:'20 גרם'},v),null);
});
