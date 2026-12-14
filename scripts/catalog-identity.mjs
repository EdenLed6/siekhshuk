import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {browseProducts,skuIdentity} from '../dist/catalog-search.mjs';

// Offline input by normalized barcode. Keep only rows without a last_seen_date.
// [chain, item_name, manufacturer_item_description, manufacturer_name,
//  quantity, unit_qty, is_weighted, item_type]. Never use identities as prices.
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const normalize=s=>clean(s).toLowerCase().replace(/['"׳״\x60]/g,'');
const letters=/[א-תa-z]/i;
const reject=/[<>@{}\\\u0000-\u001f\u202a-\u202e\u2066-\u2069]|https?:|www\.|\d{8}|מבצע|ביטול|למחיקה|לא פעיל|מבוטל|טעות|הנחה|חינם/i;
const units=new Map([
  ['גרם','g'],['גרמים','g'],['גר','g'],['ג','g'],['קילוגרם','kg'],['קילו','kg'],['קילוגרמים','kg'],['קג','kg'],
  ['מל','ml'],['סמק','ml'],['מיליליטר','ml'],['מיליליטרים','ml'],['ליטר','l'],['ליטרים','l'],
  ['יחידה','u'],['יחידות','u'],['יח','u'],['מטרים','m'],['מטר','m']
]);
function measure(qty,unit){
  const u=units.get(normalize(unit)),n=Number(qty);
  if(!u||!(n>0&&Number.isFinite(n)))return '';
  return u==='kg'||u==='l'?Math.round(n*1000000)+(u==='kg'?'g':'ml'):Math.round(n*1000)+u;
}
const reportedMeasures=/(\d+(?:\.\d+)?)\s*(גרמים|גרם|גר|ג|מיליליטרים|מיליליטר|מל|סמק|קג|קילו|קילוגרם|ליטרים|ליטר|יחידות|יחידה|יח)(?![א-תa-z])/gi;
function makerName(value){
  const label=clean(value);
  if(!letters.test(label)||label.length<2||label.length>82||reject.test(label)||/[.,\/:+(\-]$/.test(label))return '';
  if(/^(?:קריות זול|מותגים|מותג פרטי|כללי|אחר|שונות|שונים|יצרן|מותג|ללא|אין|לא ידוע|לא רלוונטי|ללא יצרן|unknown|null|none|na)$/i.test(label))return '';
  if(/ייבוא|יבוא|הפצה|מחסן|ספק|מוצרים שונים|רשתות|לא מוגדר|משווק|מיוצר|עבור|היצרן|&#|בעמ.+|[:;]/.test(normalize(label)))return '';
  if(/\d/.test(label)&&!/\b(?:18|19|20)\d{2}\b/.test(label))return '';
  if(label.length>=49||[19,20].includes(label.length)&&!/בעמ$/.test(normalize(label)))return '';
  if(label.includes('(')!==label.includes(')'))return '';
  return label;
}
function titleName(value,p,pack){
  const label=clean(value);
  if(!letters.test(label)||label.length<7||label.length>85||reject.test(label))return '';
  if(/\d\s*[*x×/]\s*\d|\*|מארז חיסכון|קרטון של/i.test(label))return '';
  // Fixed-width feeds often omit the last word or a partial character.
  const ending=/\d\s*(גרם|קג|קילו|קילוגרם|מל|ליטר|מיליליטר|יחידות|מטרים)$/.test(normalize(label));
  if([19,20,23,24,25,39,40,49,50].includes(label.length)&&!ending)return '';
  if(/לפסח|כשר|בדצ|חדש|מהדרין|למהדרין|ללא תוספת|רגיש ל|קלוריות|ללג|[ ]\d{5,}|&#/.test(normalize(label)))return '';
  if(label.includes('(')!==label.includes(')'))return '';
  if(/[.,\/:+(\-]$| (?:עם|על|של|ללא|במילוי|בטעם|בריח|בניחוח|כולל|אריזת|לפי|בציפוי|בתוספת|ב|ל|מ|ו)$/.test(label))return '';
  const words=normalize(label),base=normalize(p.name);
  if(label.length<p.name.length||words.split(' ').length<2)return '';
  const matches=new Set(base.split(/[^א-תa-z]+/).filter(w=>w.length>2&&words.includes(w)));
  if(matches.size<2&&!(base.length>=9&&words.startsWith(base)))return '';
  for(const m of words.matchAll(reportedMeasures))if(measure(m[1],m[2])!==pack)return '';
  for(const regex of [/\d+(?:\.\d+)?\s*%/g,/\b(?:xl|l|m|s)\b/gi,/ללא|בלי|נטול|דל |אורגני|טבעוני|פרווה|חופש|אומגה|קפוא|מוקפא|טרי|חריף|כשר/g]){
    const attributes=s=>[...new Set(s.match(regex))].sort().join(' ');
    if(attributes(base)!==attributes(words))return '';
  }
  return label;
}
function record(table,key,label,bit){
  if(!label)return;
  const candidate=table.get(key)??{label,mask:0};
  candidate.mask|=bit;
  table.set(key,candidate);
}
const corroborated=table=>[...table.values()].filter(c=>c.mask&(c.mask-1));
function auditOne(p,raw,chainBits,held){
  if(p.review||held)return {reason:'held'};
  if(!raw?.length)return {reason:'no-source'};
  const m=/^(\d+(?:\.\d+)?)\s+(.+)$/.exec(clean(p.size));
  const pack=m&&measure(m[1],m[2]);
  if(!pack)return {reason:'unknown-size'};
  if(/\d\s*[*x×]\s*\d/i.test(p.name)||
    [...normalize(p.name).matchAll(reportedMeasures)].some(m=>measure(m[1],m[2])!==pack))return {reason:'ambiguous-label-pack'};
  const makers=new Map(),allMakers=new Set(),titles=new Map();
  let matches=0;
  for(const [chain,name,description,maker,quantity,unit,weighed] of raw){
    if(weighed==='1')return {reason:'weighed-conflict'};
    const label=makerName(maker);
    const key=normalize(label).replace(/\s+בעמ$/,'');
    if(key)allMakers.add(key);
    const size=measure(quantity,unit);
    if(!size)continue;
    // A single unspecified selling unit supplies no net weight evidence.
    if(size==='1000u'&&size!==pack)continue;
    if(size!==pack)return {reason:'pack-conflict'};
    const bit=chainBits.get(chain);
    matches|=bit;
    record(makers,key,label,bit);
    for(const field of [description,name]){
      const text=titleName(field,p,pack);
      record(titles,normalize(text),text,bit);
    }
  }
  if(!(matches&(matches-1)))return {reason:'insufficient-pack-evidence'};
  const names=corroborated(titles),companies=corroborated(makers);
  const title=names.length===1?names[0]:null;
  // A short retailer label is not a conflicting manufacturer if it is
  // the complete first word of the corroborated legal company name.
  const candidate=companies.length===1?companies[0]:null;
  const official=candidate&&normalize(candidate.label);
  const company=candidate&&[...allMakers].every(key=>
    key===official.replace(/\s+בעמ$/,'')||
    (/בעמ$/.test(official)&&key.length>=3&&!key.includes(' ')&&official.startsWith(key+' ')))?candidate:null;
  return {
    reason:'reviewed',fullName:title?.label||'',manufacturer:company?.label||'',
    titleMask:title?.mask||0,makerMask:company?.mask||0,
    nameStatus:title?'supported-name':names.length>1?'conflicting-names':'insufficient-names',
    makerStatus:company?'supported-maker':allMakers.size>1?'conflicting-manufacturers':'insufficient-manufacturers'
  };
}
export function buildIdentities(catalog,evidence,asOf){
  const chains=[...new Set(Object.values(evidence).flatMap(rows=>rows.map(r=>r[0])))].sort();
  if(chains.length>31)throw Error('Chain mask capacity exceeded');
  const chainBits=new Map(chains.map((s,i)=>[s,1<<i]));
  const duplicates=new Set(),seen=new Set();
  for(const [id] of catalog.rows){
    const code=skuIdentity(id);
    if(seen.has(code))duplicates.add(code);
    seen.add(code);
  }
  const rows={},audit={},stats={unique:0,fullNames:0,manufacturers:0,both:0,reasons:{}};
  for(const p of browseProducts(catalog)){
    const code=skuIdentity(p.id);
    if(Object.hasOwn(audit,code))continue;
    const item=auditOne(p,evidence[code],chainBits,duplicates.has(code));
    audit[code]=item;
    stats.unique++;
    for(const k of [item.reason,item.nameStatus,item.makerStatus])if(k)stats.reasons[k]=(stats.reasons[k]||0)+1;
    if(!item.fullName&&!item.manufacturer)continue;
    if(item.fullName)stats.fullNames++;
    if(item.manufacturer)stats.manufacturers++;
    if(item.fullName&&item.manufacturer)stats.both++;
    rows[p.id]=[p.name,p.brand,p.size,item.fullName,item.manufacturer,item.titleMask,item.makerMask];
  }
  return {data:{asOf,chains,rows},stats,audit};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [path,asOf,report]=process.argv.slice(2);
  if(!path||!/^\d{4}-\d\d-\d\d$/.test(asOf))throw Error('Usage: node scripts/catalog-identity.mjs evidence.json YYYY-MM-DD [local-audit.json]');
  const read=path=>JSON.parse(readFileSync(path,'utf8'));
  const {data,stats,audit}=buildIdentities(read(new URL('../dist/data/assortment.json',import.meta.url)),read(path),asOf);
  writeFileSync(new URL('../dist/data/product-identities.json',import.meta.url),JSON.stringify(data)+'\n');
  if(report)writeFileSync(report,JSON.stringify({stats,chains:data.chains,audit})+'\n');
  console.log(stats);
}
