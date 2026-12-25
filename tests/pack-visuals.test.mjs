import test from 'node:test';
import assert from 'node:assert/strict';
import {productImage} from '../dist/catalog-images.mjs';
import {productVisual} from '../dist/product-visuals.mjs';
import {dairyPacks,additionalDairy} from '../scripts/dairy-pack-evidence.mjs';
import {otherPacks} from '../scripts/other-pack-evidence.mjs';
import {visualKind} from '../dist/visual-library.mjs';

const milk=dairyPacks.find(p=>p.id==='7290116930695');
test('orange Tnuva carton only follows the reviewed one litre lactose-free pack',()=>{
  assert.equal(productVisual(milk).key,'item-7290116930695');
  for(const patch of [{id:'7290116930696'},{name:'חלב דל לקטוז 2%'},{brand:'טרה'},{size:'2 ליטר'},{review:'changed'},{review:'previous'}]){
    assert.notEqual(productVisual({...milk,...patch}).key,'item-7290116930695');
  }
  for(const p of [milk,{...milk,image:'https://bad.invalid/a.jpg'}]){
    assert.match(productImage(p),/data-visual="item-7290116930695"/);
    assert.doesNotMatch(productImage(p),/bad\.invalid|wolt\.com|src=/);
  }
});

test('distinct pack references cannot leak into group art or turn into exact photos',()=>{
  const records=[...dairyPacks,...additionalDairy,...otherPacks];
  for(const p of records){
    const v=productVisual(p);
    assert.equal(v.kind,'render',p.id);
    assert.equal(v.pack,'reviewed',p.id);
    assert.equal(visualKind(v.key),'render');
    assert.doesNotMatch(productImage(p),/https?:\/\/(?!www\.w3\.org)|<image|<img|src=|<script|style=/i);
  }
  const others=dairyPacks.filter(p=>p.id!==milk.id);
  for(const p of others){
    assert.notEqual(productVisual(p).key,productVisual(milk).key);
    assert.doesNotMatch(productImage({choices:[milk,p]}),/data-visual="item-/);
  }
});
test('explicit package names may choose a neutral form, metadata cannot grant approval',()=>{
  const item={name:'מים מינרליים בבקבוק',size:'1 ליטר',id:'88776655'};
  assert.equal(productVisual(item).pack,'form');
  assert.notEqual(productVisual({...item,review:'changed'}).pack,'form');
  assert.equal(productVisual({name:'חלב נטול לקטוז 2%',image:milk.source,id:milk.id}).pack,undefined);
});

import {productLabel} from '../dist/locale.mjs';
import {checkPackIndex} from '../scripts/pack-index.mjs';
import ledger from '../docs/visual-rights.json' with {type:'json'};

test('RTL does not put adjacent percentage and litre digits on the same run',()=>{
  assert.equal(productLabel('חלב נטול לקטז2% 1ל תנובה'),'חלב נטול לקטוז 2% · 1 ליטר תנובה');
  assert.equal(productLabel('חלב מלא 3.8% 1ליטר תנובה'),'חלב מלא 3.8% · 1 ליטר תנובה');
});
test('a changed review or swapped approved image cannot be silently published',()=>{
  checkPackIndex(ledger);
  for(const change of [
    p=>p.review='0'.repeat(64),
    p=>p.asset='f'.repeat(64),
    p=>p.key='item-7290000040974'
  ]){
    const altered=structuredClone(ledger);
    change(altered.packs[milk.id]);
    assert.throws(()=>checkPackIndex(altered),/Invalid package review/);
  }
});
