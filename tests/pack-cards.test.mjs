import assert from 'node:assert/strict';
import {test} from 'node:test';
import {packMatch,creditHtml} from '../dist/pack-cards.mjs';
import rows from '../dist/pack-card-data.mjs';
import {credits,validateCards} from '../scripts/verify-card-photos.mjs';
const product={id:'12345670',name:'Sample',size:'100 g',brand:'Pack'};
const row={...product,code:'12345670',revision:'front_en-1-2',uploader:'Jane & Co',hash:'a'.repeat(64)};
const list={12345670:row};
test('a verified community upload retains its product attribution without inventing a photographer',()=>{
  const id='7290000040974';
  assert.equal(credits[id]?.selection,'collective');
  const html=creditHtml(rows[id]);
  assert.match(html,/© Open Food Facts contributors/);
  assert.ok(html.includes(credits[id].product));
  assert.doesNotMatch(html,/openfoodfacts-contributors/);
  for(const change of [{credit:''},{product:'https://world.openfoodfacts.org/'},{selection:'plain'},{uploader:'someone'},{sourceHash:'a'.repeat(64)}]){
    assert.throws(()=>validateCards({...rows,[id]:{...rows[id],...change}},
      {...credits,[id]:{...credits[id],...change}}));
  }
});

test('package graphics do not change identity and an app upload cannot stand in for a producer',()=>{
  const id='7290000240541';
  assert.equal(credits[id]?.selection,'contributor-org');
  assert.throws(()=>validateCards(rows,{...credits,[id]:{...credits[id],selection:'producer'}}));
  const forged={selection:'plain',uploader:'someone'};
  assert.throws(()=>validateCards({...rows,[id]:{...rows[id],...forged}},
    {...credits,[id]:{...credits[id],...forged}}),/Embedded attribution/);
  for(const code of ['7290000066318','80042556','80177173']){
    assert.equal(packMatch(rows[code])?.id,code);
    assert.equal(packMatch({...rows[code],choices:[rows[code]]}),null);
  }
});
test('a known producer cannot be substituted for the reviewed uploader or front',()=>{
  const id='8076800195019';
  for(const change of [{uploader:'org-nestle-france'},{revision:'front_de-37-2344'},{selection:'plain'}]){
    assert.throws(()=>validateCards({...rows,[id]:{...rows[id],...change}},
      {...credits,[id]:{...credits[id],...change}}),/producer/i);
  }
});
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

test('a generic contributor placeholder cannot pass as a verified uploader',()=>{
  const id='7290000042411';
  for(const uploader of ['openfoodfacts-contributors','   ']){
    assert.throws(()=>validateCards({...rows,[id]:{...rows[id],uploader}},
      {...credits,[id]:{...credits[id],uploader}}),/uploader/);
  }
});

test('second review binds the new fronts to the exact pack and keeps unresolved shots out',()=>{
  for(const [id,revision] of [['72961209','front_ru-1-4'],['5413548280189','front_en-19-70'],['8008343200134','front_fr-21-74']]){
    assert.equal(credits[id].revision,revision);
    assert.equal(packMatch(rows[id]),rows[id]);
    assert.equal(packMatch({...rows[id],size:'different'}),null);
  }
  assert.equal(credits['5413548280189'].uploader,'org-ferrero-france-commerciale');
  for(const id of ['7290104964718','850004207789'])assert.equal(rows[id],undefined);
  const id='8076809529419';
  assert.equal(rows[id].revision,'front_de-43-1375');
  assert.equal(credits[id].selection,'collective');
  const promo={uploader:'org-barilla-france-sa',revision:'front_fr-81-1694',selection:'producer',
    source:credits[id].source.replace('/43.jpg','/81.jpg')};
  assert.throws(()=>validateCards({...rows,[id]:{...rows[id],...promo}},
    {...credits,[id]:{...credits[id],...promo}}),/Unreviewed producer/);
});
