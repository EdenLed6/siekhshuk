import test from 'node:test';
import assert from 'node:assert/strict';
import {familyById,familyForSku,skuInfo} from '../dist/equivalents.mjs';
import {browseProducts,indexItem,searchIndexed} from '../dist/catalog-search.mjs';
import {groupCards} from '../dist/catalog-groups.mjs';
import reviewed from '../scripts/reviewed-equivalents.json' with {type:'json'};

// Archived descriptions and measured weights agreed across 2 or more chains per code.
const grams={
  'flour-white-spelt-1kg':1000,'flour-wheat-80pct-1kg':1000,
  'beans-white-500g':500,'quinoa-red-500g':500,'wheat-1kg':1000,
  'rice-persian-1kg':1000,'rice-jasmine-1kg':1000,
  'peas-frozen-800g':800,'peas-fine-frozen-600g':600,
  'strawberries-frozen-300g':300,'baking-powder-10x10g':100
};

test('dry and frozen packs respect net weights even when retailers switch kg to g',()=>{
  for(const [key,expected] of Object.entries(grams)){
    const family=familyById('family:'+key);
    assert.ok(family,key);
    const rows=reviewed.find(([id])=>id===key)[3];
    assert.deepEqual(family.ids,rows.map(r=>r[0]));
    for(const [id,,,size] of rows){
      const [amount,unit]=size.split(' ');
      assert.equal(Number(amount)*({גרם:1,קילוגרם:1000})[unit],expected,id);
      assert.equal(skuInfo(id).warning,false);
    }
  }
});

test('rice variety, flour grain, pea size, fresh fruit and special packs stay separate',()=>{
  for(const [id,other,key] of [
    ['7290000515038','7290002973829','flour-white-spelt-1kg'],
    ['7290000515090','7290002972426','flour-wheat-80pct-1kg'],
    ['7290000211442','7290018571712','rice-persian-1kg'],
    ['7290100700396','7290018571705','rice-jasmine-1kg'],
    ['7290000104201','7290003359257','peas-fine-frozen-600g'],
    ['7290000104676','7290117266588','peas-frozen-800g'],
    ['7290000100128','7290019997962','strawberries-frozen-300g']
  ]){
    assert.equal(familyForSku(id)?.id,'family:'+key);
    assert.equal(familyForSku(other),familyForSku(id));
  }
  // Vacuum packs, organic quinoa, Passover baking powder, fresh strawberries, whole beans.
  for(const sku of ['7290015347174','7290017068947','7290013994295','7290017068411','7290112843951','7290000104683']){
    assert.equal(familyForSku(sku),undefined,sku);
  }
});

test('matching manufacturer, generic label and weight do not override distinguishing features',()=>{
  // Sesame vs grill, regular vs tricolor, anchovies vs pepper, different laundry scents.
  for(const code of ['7290106574953','7290115204698','7290000060200','7290000061450',
    '7290019196167','7290019196174','7290108351705','7290108351712']){
    assert.equal(familyForSku(code),undefined,code);
  }
});

test('searching a specific brand still reveals both SKUs when the whole family shares a brand',()=>{
  const rows=reviewed.flatMap(g=>g[3].map(p=>p.slice(0,5)));
  const items=Array.from(browseProducts({rows}),indexItem);
  const results=q=>groupCards(searchIndexed(items,[],q),true,q);
  for(const [key,query] of [
    ['flour-white-spelt-1kg','קמח כוסמין לבן שטיבל'],
    ['beans-white-500g','שעועית לבנה סוגת 500 גרם']
  ]){
    const family=familyById('family:'+key);
    const generic=results(family.he);
    assert.equal(generic.filter(c=>c.family===family).length,1);
    const exact=results(query);
    assert.ok(!exact.some(c=>c.family===family));
    for(const id of family.ids)assert.ok(exact.some(c=>c.id===id));
  }
});
