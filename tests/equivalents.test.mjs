import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {auditEquivalents} from '../scripts/equivalence-audit.mjs';
import {families,familyForSku,familyById,skuInfo} from '../dist/equivalents.mjs';
import {browseProducts,indexItem,searchIndexed} from '../dist/catalog-search.mjs';

const reviewed=JSON.parse(readFileSync(new URL('../scripts/reviewed-equivalents.json',import.meta.url),'utf8'));
const rows=reviewed.flatMap(([, , ,entries])=>entries.map(entry=>entry.slice(0,5)));

test('reviewed groups have stable IDs, unique exact products and a compact browser snapshot',()=>{
  const {source,stats}=auditEquivalents({rows});
  assert.deepEqual(stats.excluded,[]);
  assert.equal(source,readFileSync(new URL('../dist/equivalence-data.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n'));
  const seen=new Set();
  for(const family of families){
    assert.match(family.id,/^family:[a-z0-9-]+$/);
    assert.equal(familyById(family.id),family);
    assert.ok(family.ids.length>=2 && family.ids.length<=8);
    for(const id of family.ids){
      assert.ok(!seen.has(id));
      seen.add(id);
      assert.equal(familyForSku(id),family);
      assert.equal(skuInfo(id).warning,false);
      assert.ok(!skuInfo(id).he.includes('undefined'));
      assert.ok(!skuInfo(id).en.includes('undefined'));
    }
  }
  assert.equal(seen.size,stats.members);
  assert.equal(familyForSku('unknown'),undefined);
  assert.equal(skuInfo('__proto__'),undefined);
});

test('egg count, size, free range and specialty claims constrain comparison',()=>{
  const family=familyForSku('723098308338');
  assert.equal(family.id,'family:eggs-l-12');
  assert.equal(familyForSku('7290005271410'),family);
  assert.equal(familyForSku('7290001201602').id,'family:eggs-l-18');
  assert.equal(familyForSku('7290001201596').id,'family:eggs-m-12');
  assert.equal(familyForSku('723098308314').id,'family:eggs-free-l-12');
  assert.equal(familyForSku('742259241963').id,'family:eggs-xl-30');
  for(const id of ['7290001201824','7290001201855','7290001201893','7296073229698','7290020584083']){
    assert.equal(familyForSku(id),undefined);
  }
});

test('Leser 12 L is searchable by manufacturer but excluded from swaps after a conflicting M label',()=>{
  const id='7290001201589', product=skuInfo(id);
  assert.match(product.he,/ביצים L.*12.*לסר/);
  for(const term of ['מלסר','מ.לסר','לסר','Leser'])assert.ok(product.terms.includes(term));
  assert.equal(product.warning,true);
  assert.equal(familyForSku(id),undefined);
  assert.ok(!skuInfo('7290005271410').terms.includes('מלסר'));
});

test('every family name finds its reviewed packs and Leser searches keep the requested grade',()=>{
  const products=[...browseProducts({rows})].map(indexItem);
  const search=q=>searchIndexed([],products,q).map(p=>p.id);
  for(const family of families){
    const found=new Set(search(family.he));
    for(const id of family.ids)assert.ok(found.has(id),family.id+' '+id);
  }
  for(const query of ['ביצים L מלסר','ביצים L מ. לסר','ביצים L לסר']){
    const ids=search(query);
    assert.equal(ids[0],'7290001201589');
    assert.ok(!ids.includes('7290001201596') && !ids.includes('7290001201572'));
  }
  assert.equal(search('ביצים M מלסר')[0],'7290001201596');
  assert.equal(search('ביצים XL מלסר')[0],'7290001201572');
});

test('different weights, jar packaging, organic claims and conflicting net weights stay separate',()=>{
  assert.equal(familyForSku('7290003643769'),familyForSku('7290002319184'));
  assert.notEqual(familyForSku('7290003643769'),familyForSku('7290001990414'));
  assert.notEqual(familyForSku('7290003643769'),familyForSku('7290003643752'));
  for(const id of ['7290003643387','7290002333951','7290010068890','7290015347181'])assert.equal(familyForSku(id),undefined);
});

test('blueberries require reviewed gram weights and keep fresh, frozen and organic packs apart',()=>{
  const fresh=familyForSku('1230000292009');
  assert.equal(fresh.id,'family:blueberries-125g');
  assert.equal(fresh.ids.length,7);
  assert.equal(familyForSku('033383222288'),fresh);
  assert.equal(familyForSku('7290013220929').id,'family:blueberries-frozen-400g');
  for(const id of ['7290018758359','7290018732205','033383220291','7290120871816','7290003224036']){
    assert.equal(familyForSku(id),undefined);
  }
});

test('build drops missing, ambiguous, changed or held identities but preserves saved baskets',()=>{
  const id='7290001201602',row=rows.find(r=>r[0]===id);
  const rest=rows.filter(r=>r!==row);
  for(const catalog of [
    {rows:rest},
    {rows:[...rest,[id,'different name',...row.slice(2)]]},
    {rows:[...rest,[...row.slice(0,3),'30 יחידות',row[4]]]},
    {rows:[...rows,['0'+id,...row.slice(1)]]},
    {rows,preserved:[[row,'2026-12-07','changed']]}
  ]){
    const {source,stats}=auditEquivalents(catalog);
    assert.deepEqual(stats.excluded,[id]);
    assert.ok(!source.includes(id) && source.includes('eggs-l-18'));
    assert.equal(stats.comparable,stats.families-1);
    assert.ok(source.includes('742259241932') && source.includes('eggs-m-12'));
  }
  const {source,stats}=auditEquivalents({rows:[]});
  assert.equal(stats.members,0);
  assert.equal(stats.families,families.length);
  assert.equal(stats.comparable,0);
  for(const family of families)assert.ok(source.includes('"'+family.id.slice(7)+'"'));
});
