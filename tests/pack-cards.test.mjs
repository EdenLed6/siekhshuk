import assert from 'node:assert/strict';
import {test} from 'node:test';
import {packMatch,creditHtml} from '../dist/pack-cards.mjs';
import rows from '../dist/pack-card-data.mjs';
import {credits,validateCards} from '../scripts/verify-card-photos.mjs';
const product={id:'12345670',name:'Sample',size:'100 g',brand:'Pack'};
const row={...product,code:'12345670',revision:'front_en-1-2',uploader:'Jane & Co',hash:'a'.repeat(64)};
const list={12345670:row};
test('package requires exact individual identity even after a weekly replacement',()=>{
  assert.equal(packMatch(product,list),row);
  for(const change of [{name:'Sample plus'},{id:'12345671'},{size:'1 kg'},{brand:'New'},{choices:[product]},{review:'changed'},{family:{}},{previousDate:'2026-01-01'},{flexible:true}]){
    assert.equal(packMatch({...product,...change},list),null);
  }
  assert.equal(packMatch(product,{}),null);
});
test('credit ties the adaptation and source to one GTIN, with no inline injection',()=>{
  const html=creditHtml(row);
  assert.match(html,/openfoodfacts.org\/product\/12345670/);
  assert.match(html,/licenses\/by-sa\/3.0/);
  assert.match(html,/Jane &amp; Co/);
  assert.doesNotMatch(creditHtml({...row,uploader:'<img src=x>'}),/<img/);
  assert.equal(creditHtml(null),'');
});

test('photo files stay pinned to the reviewed revisions, source paths and credits',()=>{
  validateCards();
  for(const change of [{license:''},{uploader:''},{revision:'front_en-99-2'},{source:credits['8076802085981'].source},{hash:'1'.repeat(64)}]){
    const id='8076800195019';
    assert.throws(()=>validateCards(rows,{...credits,[id]:{...credits[id],...change}}));
  }
  for(const id of ['8000380004676','7290008597906','7290019939054'])assert.equal(rows[id],undefined);
  assert.equal(rows['8076800195019'].code,'8076800195019');
  assert.match(creditHtml(rows['produce:carrot']),/Wikimedia Commons/);
});
