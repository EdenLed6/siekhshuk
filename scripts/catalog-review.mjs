// Offline report. Include the optional private source audits to explain rejected fields.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {browseProducts,indexItem,searchIndexed,skuIdentity} from '../dist/catalog-search.mjs';
import {departments,classifyProduct} from '../dist/departments.mjs';
import {checkoutLine} from '../dist/shopping-eligibility.mjs';
import {familyForSku,skuInfo} from '../dist/equivalents.mjs';
import {identityFor,sourceChains} from '../dist/product-identities.mjs';
import {combinedRange,groupCards,comparablePack} from '../dist/catalog-groups.mjs';
import {decodePriceRange} from '../dist/price-ranges.mjs';
import {displayRanges} from './retail-fallback.mjs';
import catalog from '../dist/data/assortment.json' with {type:'json'};
import identities from '../dist/data/product-identities.json' with {type:'json'};
import produce from '../dist/data/produce.json' with {type:'json'};

const [out,day,identityPath,duplicatePath,evidencePath]=process.argv.slice(2);
if(!out||!/^\d{4}-\d\d-\d\d$/.test(day))throw Error('Pass output directory and YYYY-MM-DD');
const read=path=>path?JSON.parse(readFileSync(path,'utf8')):{};
const audit=read(identityPath).audit||{},duplicates=read(duplicatePath),evidence=read(evidencePath);
const ranges=displayRanges(), now=new Date(day+'T12:00:00Z');
const listings=Array.from(browseProducts(catalog),p=>indexItem({...p,...identityFor(p,identities)}));
const products=listings.filter(p=>!checkoutLine(p));
const stats={asOf:day,unique:listings.length,shopping:products.length,hidden:listings.length-products.length,loose:produce.products.length,other:0,unclassified:0,
  names:0,manufacturers:0,both:0,flexible:0,groupedItems:0,manual:0,priced:0,physical:0,online:0,mixed:0,
  retailOnly:0,pricedLoose:0,groupRanges:0,partialFamilies:0,pricedFamilies:0,searchChecks:0};
const prices=new Map(),groupById=new Map();
const lookup=id=>prices.get(id);
for(const p of products.concat(produce.products)){
  if(p.review==='changed')continue;
  const r=decodePriceRange(ranges,p.id,now);
  if(!r)continue;
  prices.set(p.id,r);
  if(p.kind==='weighed'){stats.pricedLoose++;continue;}
  stats.priced++;stats[r.channel]++;
  if(r.retail&&r.channel==='physical')stats.retailOnly++;
}
const cards=groupCards(products,true);
const all=cards.flatMap(c=>c.choices||[c]);
assert.deepEqual(all.map(p=>p.id).sort(),products.map(p=>p.id).sort());
assert.equal(new Set(all.map(p=>skuIdentity(p.id))).size,products.length);
for(const c of cards){
  if(!c.choices)continue;
  if(c.family){stats.flexible++;stats.groupedItems+=c.family.ids.length;}
  else stats.manual++;
  const range=combinedRange(c.choices,lookup,now);
  const members=c.choices.filter(comparablePack).map(p=>lookup(p.id)).filter(Boolean);
  if(range){
    assert.equal(range.count,members.length);
    assert.equal(range.maxAgorot,Math.max(...members.map(r=>r.maxAgorot)));
    assert.equal(range.minAgorot,Math.min(...members.map(r=>r.minAgorot)));
    stats.groupRanges++;
    if(c.family){
      const eligible=combinedRange(c.choices.filter(p=>c.family.ids.includes(p.id)),lookup,now);
      if(eligible){stats.pricedFamilies++;if(eligible.count<eligible.total)stats.partialFamilies++;}
    }
  }else assert.equal(members.length,0);
  for(const p of c.choices)groupById.set(p.id,{range,card:c});
}

const cols=['ברקוד','שם בקטלוג','שם עם אסמכתאות','תיאור נוסף','מותג או תווית ספק','יצרן מדווח שאומת','מצב היצרן','מצב השם','אריזה','מחלקה','תת מחלקה','החלטת השוואה','שם הקבוצה','אחרים בשם ובגודל דומים','מחיר גבוה בשקלים','מחיר נמוך בשקלים','מקור המחירים','תחילת התקופה','סוף התקופה','גבוה בקבוצה','נמוך בקבוצה','ברקוד הקצה הגבוה','ברקוד הקצה הנמוך','מקור היצרן','מקור השם','קישור למחיר גבוה','קישור למחיר נמוך'];
const todoCols=['ברקוד','שם בקטלוג','אריזה','מותג או תווית ספק','סיבת הבדיקה','דיווחי יצרן לא מאומתים','מחלקה','תת מחלקה','מה דרוש','תיקון מוצע','אסמכתה'];
const issues={
  'no-source':'אין שורה פתוחה בארכיון','held':'הרשומה השתנתה או חסרה','pack-conflict':'סתירה בין גדלי אריזה',
  'unknown-size':'גודל לא ברור','insufficient-pack-evidence':'אין שתי אסמכתאות לאריזה',
  'conflicting-names':'שמות שונים לאותו ברקוד','conflicting-manufacturers':'דיווחי יצרן סותרים',
  'weighed-conflict':'סתירה בין אריזה ומשקל','insufficient-manufacturers':'אין אימות משתי רשתות',
  'insufficient-names':'אין אימות לשם מלא','supported-name':'שם עם שתי אסמכתאות','supported-maker':'יצרן עם שתי אסמכתאות'
};
const text=v=>'"'+String(v??'').replace(/^\s*[=+@-]/,s=>"'"+s).replace(/[\r\n]+/g,' ').replaceAll('"','""')+'"';
const line=row=>row.map(text).join(',');
const money=v=>v?(v/100).toFixed(2):'';
const chains=mask=>sourceChains(mask,identities.chains).join(' | ');
const rows=[line(cols)],todo=[line(todoCols)];
for(const p of [...listings,...produce.products.map(indexItem)]){
  const reason=checkoutLine(p);
  if(reason){
    const excluded=Array(cols.length).fill('');
    [excluded[0],excluded[1],excluded[4],excluded[8]]=[p.id,p.name,p.brand,p.size];
    excluded[9]='שורות קופה';excluded[10]=reason;excluded[11]='מוסתר מהקנייה';
    rows.push(line(excluded));
    continue;
  }
  const code=skuIdentity(p.id),a=audit[code]||{},info=skuInfo(p.id);
  const loose=p.kind==='weighed',family=familyForSku(p.id);
  const placement=classifyProduct(p),d=departments.find(d=>d.id===placement.id);
  const sub=d.subs.find(s=>s.id===placement.sub).he;
  if(placement.id==='other'){stats.other++;if(placement.sub==='more')stats.unclassified++;}
  if(p.fullName)stats.names++;
  if(p.manufacturer)stats.manufacturers++;
  if(p.fullName&&p.manufacturer)stats.both++;
  for(const term of [p.name,p.fullName,p.brand,p.manufacturer,p.alias,info?.he]){
    if(!term)continue;
    assert.equal(searchIndexed([p],[],term)[0]?.id,p.id,term);
    stats.searchChecks++;
  }
  const r=lookup(p.id),group=groupById.get(p.id),g=group?.range;
  const status=(field,value)=>loose?'תוצרת בתפזורת':issues[a[field]||a.reason]||(value?'דיווח נתמך':'לא אומת');
  const why=status('makerStatus',p.manufacturer);
  const action=loose?'לפי משקל':family?'הזול בסניף או ברקוד מדויק':p.review?'בדיקה חוזרת':group?'בחירה ידנית בלבד':'ברקוד מדויק';
  rows.push(line([p.id,p.name,p.fullName,p.alias||info?.he,p.brand,p.manufacturer,why,status('nameStatus',p.fullName),p.size,d.he,sub,action,
    family?.he||group?.card.name,duplicates[p.id]?.labelMatches,money(r?.maxAgorot),money(r?.minAgorot),
    ({physical:'סניפים',online:'אונליין לפני משלוח',mixed:'סניפים ואונליין לפני משלוח'})[r?.channel]||'אין מחיר מאומת שמור',
    r?.asOf,r?.latestAsOf,money(g?.maxAgorot),money(g?.minAgorot),g?.high.id,g?.low.id,chains(a.makerMask),chains(a.titleMask),r?.maxSourceUrl,r?.sourceUrl]));
  if(!loose&&!p.manufacturer){
    const names=[...new Set((evidence[code]||[]).map(x=>x[3]?.trim()).filter(n=>n&&n!=='0'&&n!=='לא ידוע'))];
    todo.push(line([p.id,p.name,p.size,p.brand,why,names.join(' | '),d.he,sub,'שם יצרן מהאריזה או ממקור רשמי עם ברקוד וגודל זהים','','']));
  }
}
assert.equal(todo.length-1,products.length-stats.manufacturers);
assert.equal(rows.length-1,listings.length+produce.products.length);
mkdirSync(out,{recursive:true});
for(const [file,lines] of [['catalog-review.csv',rows],['manufacturer-review.csv',todo]])
  writeFileSync(join(out,file),'\ufeff'+lines.join('\r\n')+'\r\n');
console.log(JSON.stringify(stats));
