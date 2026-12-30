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

test('new loose produce photos require the reviewed variety and exclude prepared packs',()=>{
  const leaf={id:'00000000',name:'חסה סלנובה',category:'פירות וירקות',size:'1 יחידות'};
  assert.equal(packMatch(leaf)?.id,'produce:salanova-lettuce');
  assert.equal(packMatch({...leaf,name:'תרד ניוזילנדי'})?.label,'CC BY 3.0 us');
  assert.equal(packMatch({...leaf,name:'תפוח אדמה בייבי אורגני'})?.id,'produce:baby-potato');
  for(const change of [{packaged:true},{brand:'Farm'},{alias:'זוג חסות סלנובה'},{name:'פטריות שמפיניון פרוסות'},{name:'שקית עירית'},{name:'חסה סלנובה ארוזה'}]){
    assert.equal(packMatch({...leaf,...change}),null);
  }
});
test('Commons evidence cannot be swapped for a different product at the same host',()=>{
  const id='7290112494221',identitySource=credits['7290112494290'].identitySource;
  assert.throws(()=>validateCards(rows,{...credits,[id]:{...credits[id],identitySource}}));
  for(const code of ['011210000094','90162602','7296073121183','7290000416021']){
    assert.equal(packMatch(rows[code])?.id,code);
    assert.equal(packMatch({...rows[code],size:'2 ליטר'}),null);
  }
});
test('loose produce uses an exact name and variety across listings, never a prepared package',()=>{
  const leaf={id:'00000000',name:'בצל ירוק',category:'פירות וירקות',size:'1 יחידות'};
  assert.equal(packMatch(leaf)?.id,'produce:scallion');
  for(const change of [{brandConflict:true},{importer:'Farm'}]){
    assert.equal(packMatch({...leaf,...change}),null);
  }
  assert.equal(packMatch({...leaf,id:'7290000000466',size:'1 קילוגרם'})?.id,'produce:scallion');
  assert.equal(packMatch({...leaf,name:'תפוח גרניסמיט**'})?.id,'produce:granny-smith');
  assert.equal(packMatch({...leaf,name:'תפוזים אורגניים בתפזורת'})?.id,'produce:orange');
  for(const changed of [{brand:'חקלאי'},{fullName:'בצל ירוק בשקית'},{size:'500 גרם'},{category:'שימורים'},{choices:[leaf]},{manufacturer:'Farm'},{review:'x'},{identityConflict:true},{previousDate:'2025-01-01'},{unit:'ml'}]){
    assert.equal(packMatch({...leaf,...changed}),null);
  }
  for(const name of ['תפוזים לסחיטה ברשת','תפוזים ברשת','מארז אבוקדו בשל האס','זוג לבבות חסה','לבבות חסה','בצל ירוק קצוץ','בצל ירוק ארוז','בצל ירוק מוקפא','כרובית 400 גרם','תפוח גרניסמיט מיובש','תפוח אדמה בייבי אורגני']){
    assert.equal(packMatch({...leaf,name,size:'1 קילוגרם'}),null,name);
  }
  assert.equal(packMatch({...rows['produce:banana'],brand:'Other'}),null);
});
test('Commons credit changes must match the actual photo, including earlier produce files',()=>{
  for(const id of ['7290112494221','produce:pear','produce:banana']){
    const changed={uploader:'Different photographer'};
    assert.throws(()=>validateCards({...rows,[id]:{...rows[id],...changed}},
      {...credits,[id]:{...credits[id],...changed}}),/Embedded attribution/);
  }
});

test('a packaged Commons front needs a reviewed individual pack identity',()=>{
  const id='7290112494221',p=rows[id];
  assert.match(creditHtml(packMatch(p)),/Daniel ya/);
  for(const change of [{id:'7290112494222'},{size:'100 גרם'},{name:'קליק עוגי'},{brand:'Other'},{choices:[p]}])assert.equal(packMatch({...p,...change}),null);
  assert.throws(()=>validateCards(rows,{...credits,[id]:{...credits[id],selection:'produce'}}));
});
test('sister projects require their own product link, source version and embedded attribution',()=>{
  for(const [id,provider] of [['050000574988','petfood'],['3574661199894','beauty']]){
    const r=credits[id],html=creditHtml(rows[id]);
    assert.equal(r.provider,provider);
    assert.ok(html.includes('https://world.open'+provider+'facts.org/product/'+r.code));
    assert.match(html,/© Open Food Facts/);
    for(const change of [{provider:'other'},{source:r.source.replace('.400.jpg','.100.jpg')},{product:r.product.replace(provider,'food')},{sourceHash:'0'.repeat(64)}]){
      assert.throws(()=>validateCards({...rows,[id]:{...rows[id],...change}},{...credits,[id]:{...r,...change}}));
    }
  }
});

test('sister projects show their collection name on each product link and retain attribution',()=>{
  for(const [provider,label] of [['beauty','Open Beauty Facts'],['petfood','Open Pet Food Facts']]){
    const entries=Object.values(rows).filter(row=>row.provider===provider);
    assert.ok(entries.length);
    for(const row of entries){
      const html=creditHtml(row);
      assert.ok(html.includes('href="'+credits[row.id].product+'">'+label+'</a>'),row.id);
      assert.ok(html.includes('© Open Food Facts'));
      assert.ok(html.includes(row.uploader==='openfoodfacts-contributors'?'© Open Food Facts contributors':row.uploader));
      assert.ok(html.includes('ODbL')&&html.includes('CC BY-SA 3.0'));
    }
  }
});
