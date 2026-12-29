import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import rows from '../dist/pack-card-data.mjs';
import {creditHtml,packMatch} from '../dist/pack-cards.mjs';
import {validateCards} from '../scripts/verify-card-photos.mjs';

const id='041501519455';
const revision='34cea82c9810d1be15ccfb01126a36ae146587e9';
const repo='https://github.com/kritikachugh/keetly_datasets';
const blob=repo+'/blob/'+revision+'/';
const license='https://creativecommons.org/publicdomain/zero/1.0/';
const credits=JSON.parse(readFileSync(new URL('../dist/assets/pack-cards/credits.json',import.meta.url)));

test('Ortega yellow corn shells keep the exact 140 g listing and original Keetly CC0 credit',()=>{
  const p=rows[id],r=credits[id];
  assert.ok(p&&r,id);
  assert.equal(p.name,'טאקו מקסיקני תירס מלא140');
  assert.equal(p.size,'140 גרם');
  assert.equal(packMatch(p),p);
  for(const patch of [{size:'280 גרם'},{name:'White corn taco shells'},{brand:'Other'},{review:true}]){
    assert.equal(packMatch({...p,...patch}),null);
  }
  assert.equal(r.provider,'keetly');
  assert.equal(r.code,id);
  assert.equal(r.selection,'own-photography');
  assert.equal(r.revision,revision);
  assert.equal(r.product,repo+'/tree/'+revision+'/product/'+id);
  assert.equal(r.source,blob+'product/'+id+'/front_cover.jpg');
  assert.equal(r.sourceHash,'c42f1eb074870297ca92925e236b29674eb7b5f58ba69e5d375bbf1224161d7f');
  assert.equal(r.barcodeSource,blob+'product/'+id+'/barcode.jpg');
  assert.equal(r.licenseSource,blob+'LICENSE-DATA.md');
  assert.equal(r.license,license);
  assert.equal(r.label,'CC0 1.0');
  assert.match(credits._licenses.photos,/Keetly.*CC0 1\.0/);
  const html=creditHtml(p);
  assert.ok(html.includes(r.product)&&html.includes(license));
  assert.match(html,/Keetly/i);
  assert.match(html,/CC0 1\.0/);
  assert.doesNotMatch(html,/openfoodfacts|Open Food Facts|Wikimedia|ODbL|BY-SA/i);
});

test('changing either the Keetly source or its license fails verification even with matching index fields',()=>{
  assert.ok(credits[id],id);
  for(const patch of [
    {source:credits[id].barcodeSource},{sourceHash:'0'.repeat(64)},{revision:'main'},
    {license:'https://creativecommons.org/licenses/by-sa/3.0/'},
    {licenseSource:blob+'LICENSE'},{provider:'food'}
  ]){
    const index={[id]:null,...rows};
    index[id]={...rows[id],...patch};
    const db={...credits,[id]:{...credits[id],...patch}};
    assert.throws(()=>validateCards(index,db),assert.AssertionError,JSON.stringify(patch));
  }
});
