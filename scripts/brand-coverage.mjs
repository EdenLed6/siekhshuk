import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {reportedMaker,reportedImporter} from '../dist/maker-label.mjs';
import {groupCards} from '../dist/catalog-groups.mjs';
import {listings} from './catalog-visual-audit.mjs';
import {productVisual} from '../dist/product-visuals.mjs';
import {brandEvidence,brandLabel,brandOptions,disputedBrand} from '../dist/brand-picker.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url),'utf8'));
const {products}=listings({catalog:read('catalog'),produce:read('produce'),
  assortment:read('assortment'),identities:process.argv[2]==='--candidate'?JSON.parse(readFileSync(process.argv[3],'utf8')):read('product-identities')});
const cards=groupCards(products,true);
const active=products.filter(row=>!row.review&&row.kind!=='weighed');
const counts=brandOptions(active);
const metrics={total:products.length,active:active.length,brands:counts.size,cards:cards.length,
  name:0,barcode:0,archive:0,official:0,makerOnly:0,importerOnly:0,manufacturers:0,importers:0,conflicts:0,neither:0,reviewed:0,featured:0,unresolved:0,missingSourceLabel:0,recoveredFromTitle:0,
  review:0,loose:0,vagueName:0,multiBrand:0,singleBrand:0,makerCards:0,unlabelled:0,missingPackShot:0};
const seen=new Set(),exceptions=[];
for(const card of cards){
  const choices=card.choices||[card];
  const labels=new Set(choices.map(p=>brandEvidence(p)?.brand||''));
  const partial=labels.delete('');
  const multi=labels.size>1;
  const expected=partial||multi?'':[...labels][0];
  assert.equal(brandLabel(card),multi?'כמה מותגים':expected);
  assert.equal(brandLabel(card,true),multi?'Multiple brands':expected?brandLabel(choices[0],true):'');
  metrics[multi?'multiBrand':expected?'singleBrand':'unlabelled']++;
  if(!multi&&!expected&&reportedMaker(choices[0])&&choices.every(p=>reportedMaker(p)===reportedMaker(choices[0])&&!brandLabel(p)))metrics.makerCards++;
  for(const p of choices){
    assert.ok(!seen.has(p.id),p.id);
    seen.add(p.id);
    const match=brandEvidence(p);
    assert.equal(brandLabel(p),match?.brand||'');
    assert.equal(Boolean(brandLabel(p,true)),Boolean(match));
    if(p.kind==='weighed'){metrics.loose++;continue;}
    const visual=productVisual(p);
    if(p.review)metrics.review++;
    else{
      if(visual.kind!=='exact')metrics.missingPackShot++;
      metrics[match?.from||'unresolved']++;
      if(match?.from==='archive'&&p.archiveEvidence.row[6]==='catalog')metrics.official++;
      if(reportedMaker(p))metrics.manufacturers++;
      if(reportedImporter(p))metrics.importers++;
      if(p.brandConflict||disputedBrand(p.id)){assert.ok(!match);metrics.conflicts++;}
      if(!p.brand){
        metrics.missingSourceLabel++;
        if(match?.from==='name')metrics.recoveredFromTitle++;
      }
    }
    if(!match&&!p.review)metrics[reportedMaker(p)?'makerOnly':reportedImporter(p)?'importerOnly':'neither']++;
    const vague=match&&/יבואן רשמי$/.test(p.name)&&!p.fullName;
    if(vague)metrics.vagueName++;
    if(!match||vague)exceptions.push([p.id,match?.brand,p.name,p.fullName,p.size,p.category,p.brand,reportedMaker(p),reportedImporter(p),
      vague?'המותג ידוע אך חסר תיאור המוצר':p.review==='changed'?'פרטי האריזה השתנו':p.review?'חסר בעדכון האחרון':
      p.brandConflict||disputedBrand(p.id)?'מותגים סותרים במקורות':reportedImporter(p)?'יבואן מדווח ללא זיהוי מותג':reportedMaker(p)?'זוהה יצרן מדווח בלבד':'אין תווית מזהה מספקת',visual.kind]);
  }
}
assert.equal(seen.size,products.length);
assert.equal(metrics.total,metrics.active+metrics.review+metrics.loose);
assert.equal(exceptions.length,metrics.review+metrics.unresolved+metrics.vagueName);
assert.equal(metrics.active,metrics.name+metrics.barcode+metrics.archive+metrics.reviewed+metrics.featured+metrics.unresolved);
assert.equal(metrics.active-metrics.unresolved,[...counts.values()].reduce((a,b)=>a+b,0));
assert.equal(metrics.unresolved,metrics.makerOnly+metrics.importerOnly+metrics.neither);
if(process.argv[2]==='--exceptions'){
  const columns=['ברקוד','מותג מזוהה','מוצר','שם מורחב','אריזה','קטגוריה','תווית מקור','יצרן מדווח','יבואן מדווח','סיבת הבדיקה','סוג תמונה'];
  function quote(value){
    const text=String(value??'');
    return '"'+(/^\s*[=+@-]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
  }
  writeFileSync(process.argv[3],'\uFEFF'+[columns,...exceptions].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n');
}
console.log(JSON.stringify({metrics,counts:Object.fromEntries([...counts].sort((a,b)=>b[1]-a[1]))},null,2));
