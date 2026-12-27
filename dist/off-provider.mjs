import {brandEvidence,brandLabel,disputedBrand,acceptsBrandSuggestion,displayBrandKey} from './brand-picker.mjs';
import {catalogText,cleanBrand,packSizeConflict,skuIdentity} from './catalog-search.mjs';
import {checkoutLine} from './shopping-eligibility.mjs';
import {skuInfo} from './equivalents.mjs';
import {productVisual} from './product-visuals.mjs';
import {validRecord} from './off-credits.mjs';

// This module is loaded on marked local preview pages only. No shop data leaves the browser.
const labelPattern=/^[\p{L}\p{M}\d '"״׳’.&()+-]+$/u;
const placeholder=/^(?:unknown|none|n a|generic|other|ללא|ללא מותג|אחר|לא ידוע|כללי)$/;
const role=/(?:^| )(?:יצרן|היצרן|יצרנית|יבואן|היבואן|יבואנית|ייבואן|משווק|מפיץ|ספק|מיובא|חברה|בעמ|manufactured|imported|distributed|manufacturer|distributor|importer|supplier|ltd|inc)(?: |$)/;
const claim=/sugar ?free|no sugar|without sugar|gluten|lactose|organic|kosher|vegan|allergen|halal|ללא|חופשי מ|נטול|מופחת|כשר|אורגני|טבעוני|חלאל|לקטוז|גלוטן/;
const token=s=>catalogText(s).replaceAll('.',' ').replace(/\s+/g,' ').trim();
function safeText(s){
  if(typeof s!=='string'||!s.trim()||s.trim()!==s||s.length>95||!labelPattern.test(s)||!/[\p{L}]/u.test(s))return false;
  const t=token(s);
  return !placeholder.test(t)&&!claim.test(t)&&!role.test(t)&&!/(?:www\.|\.[a-z]{2,}(?:$|\b))/i.test(s);
}
function key(code){
  if(typeof code!=='string'||!/^(?:\d{8}|\d{12,14})$/.test(code))return '';
  let sum=0;
  for(let i=code.length-1;i>=0;i--)sum+=Number(code[i])*((code.length-i)%2?1:3);
  const padded=code.padStart(14,'0');
  const restricted=padded.startsWith('000000')?/^[02]/.test(padded[6]):
    /^9/.test(padded)||/^(?:02|04|98|99|2)/.test(padded.slice(1));
  if(sum%10||restricted)return '';
  return padded;
}
const asset=/^\/off\/assets\/[a-f0-9]{64}\.webp$/;
function approvedPhoto({code,url,revision,photo:p},manifest){
  if(manifest.enabled.photos!==true)return null;
  if(!p||!asset.test(p.path)||!asset.test(p.small)||p.path!=='/off/assets/'+p.sha256+'.webp')return null;
  if(![p.width,p.height].every(n=>Number.isInteger(n)&&n>0&&n<=8192))return null;
  if(![p.retrieved,p.verified].every(s=>typeof s==='string'&&Number.isFinite(Date.parse(s))))return null;
  // Reuse the exact credit-page rules without letting an unrelated brand decide the photo.
  return validRecord({code,url,revision,photo:p},manifest)?p:null;
}
function quantity(value){
  const match=/^(\d{1,6})(?:\.(\d{1,4}))?\s*(g|kg|ml|cl|l|גרם|קג|קילוגרם|מל|מיליליטר|ליטר)$/.exec(value);
  if(!match)return '';
  const [,integer,fraction='',unit]=match;
  const n=Number(integer+fraction.padEnd(4,'0'));
  const scale=/^(?:kg|קג|קילוגרם|l|ליטר)$/.test(unit)?1000:unit==='cl'?10:1;
  return n?n*scale+(/^(?:g|kg|גרם|קג|קילוגרם)$/.test(unit)?'g':'ml'):'';
}
function matchesCore(p,expected){
  return p&&expected&&p.id===expected[0]&&p.name===expected[1]&&p.size===expected[2]&&
    cleanBrand(p.brand)===expected[3]&&(p.fullName||'')===expected[4]&&
    !p.previousDate&&!p.review&&!p.brandConflict&&!p.flexible&&!p.choices&&p.kind!=='weighed'&&
    !disputedBrand(p.id)&&!skuInfo(p.id)?.warning&&!packSizeConflict(p)&&!checkoutLine(p);
}
function eligibleManifest(m,now){
  return m&&typeof m.fixture==='boolean'&&typeof m.version==='string'&&/^[a-f0-9]{8,64}$/.test(m.version)&&
    Number.isSafeInteger(m.expires)&&now()<m.expires*1000&&
    m.enabled?.master!==false&&
    ['photos','brands','aliases'].some(k=>m.enabled?.[k]===true);
}
const signature=m=>JSON.stringify([m.version,m.expires,m.fixture,m.enabled.photos,m.enabled.brands,m.enabled.aliases]);

// The separate, approved export is the trust boundary. Neither the guards nor the
// supplemental word index ever mutate a catalog field or join a durable index.
export function createOffProvider(manifest,database,bindings,products,now=Date.now){
  if(!eligibleManifest(manifest,now)||!database||!bindings)return null;
  const {version,expires,enabled,fixture}=manifest;
  if(database.version!==version||bindings.version!==version||database.expires!==expires||
     database.fixture!==fixture||!Array.isArray(database.records)||!bindings.guards)return null;
  const guards=bindings.guards,rows=new Map(),index=new Map(),local=new Map(),seen=new Set();
  for(const p of products){
    const gtin=key(p.id);
    if(gtin)local.set(gtin,local.has(gtin)?null:p);
  }
  function rowFor(p){
    if(!p||p.choices||now()>=expires*1000)return null;
    const row=rows.get(p.id);
    return row&&matchesCore(p,guards[row.code])?row:null;
  }
  function missing(p){
    const row=rowFor(p);
    if(!row?.brand||enabled.brands!==true||!acceptsBrandSuggestion(p))return '';
    return row.brand;
  }
  function brand(p){
    if(!p?.choices)return missing(p);
    const names=p.choices.map(item=>brandLabel(item)||missing(item));
    return names[0]&&names.every(v=>v===names[0])?names[0]:'';
  }
  function photo(p){
    if(enabled.photos!==true)return null;
    const candidate=rowFor(p)?.photo;
    return candidate&&productVisual(p).kind!=='exact'?candidate:null;
  }
  function eligibleAlias(p){
    const row=rowFor(p);
    if(!row||enabled.aliases!==true||row.badBrand)return false;
    if(row.brand&&!missing(p))return false;
    return Boolean(brandEvidence(p)||acceptsBrandSuggestion(p));
  }
  function add(text,id,type){
    const t=token(text);
    if(!index.has(t))index.set(t,[]);
    index.get(t).push({id,type});
  }
  for(const record of database.records){
    const gtin=key(record?.code);
    if(!gtin)continue;
    if(seen.has(gtin))return null;
    seen.add(gtin);
    const p=local.get(gtin);
    if(!matchesCore(p,guards[record.code])||!record.revision||!record.checked||
       record.url!=='https://world.openfoodfacts.org/product/'+record.code)continue;
    const value=record.brand;
    const valid=safeText(value)&&value.length<=55&&!/(?:^| )(?:בטעם|בטעמי|בניחוח|מבית|בסגנון|flavor|flavour|by)(?: |$)/.test(token(value))&&
      ![p.manufacturer,p.brand,p.importer].some(name=>name&&token(name)===token(value));
    const aliases=Array.isArray(record.aliases)?record.aliases.filter(s=>safeText(s)&&!/[0-9]/.test(s)):[];
    rows.set(p.id,{code:record.code,brand:valid?value:'',badBrand:value!=null&&!valid,
      aliases,photo:approvedPhoto(record,manifest)});
    if(missing(p))for(const label of new Set([value,displayBrandKey(value,true)]))add(label,p.id,'brand');
    if(eligibleAlias(p))for(const text of aliases)add(text,p.id,'alias');
  }
  function extra(query,native){
    if(!query||!/[\p{L}]/u.test(query)||now()>=expires*1000)return [];
    const q=catalogText(query);
    const parts=q.match(/^(.+?)\s+(\d+(?:\.\d+)?\s*[^\d ]+)$/);
    const size=parts?quantity(parts[2]):'';
    if(parts&&!size)return [];
    const hits=index.get(token(parts?parts[1]:q));
    if(!hits)return [];
    const results=[],existing=new Set(native.map(p=>skuIdentity(p.id)));
    for(const {id,type} of hits){
      const p=local.get(key(id));
      if(existing.has(skuIdentity(id))||size&&quantity(catalogText(p.size))!==size)continue;
      if(!(type==='brand'?missing(p):eligibleAlias(p)))continue;
      existing.add(skuIdentity(id));results.push(p);
    }
    return results;
  }
  function credit(p){
    const row=rowFor(p);
    return row&&(photo(p)||missing(p)||row.aliases.length&&eligibleAlias(p))?'#off-'+row.code:'';
  }
  return {version,expires,fixture,brand,photo,extra,credit,signature:signature(manifest)};
}

export async function loadOff(products,request=fetch,now=Date.now,previous=null){
  try{
    const signal=AbortSignal.timeout(4500);
    const get=async path=>{
      const r=await request(path,{credentials:'omit',redirect:'error',cache:'no-store',signal});
      if(!r.ok)throw Error('Provider unavailable');
      return r.json();
    };
    const m=await get('/off/manifest.json');
    if(!eligibleManifest(m,now))return null;
    if(previous&&signature(m)===previous.signature)return previous;
    const suffix='.json?v='+m.version;
    const [database,guards]=await Promise.all([get('/off/database'+suffix),get('/off/guards'+suffix)]);
    return createOffProvider(m,database,guards,products,now);
  }catch{return null;}
}

export function watchOff(products,onUpdate,load=loadOff){
  let epoch=0,expiry,active=null;
  function update(next){
    if(next===active)return;
    clearTimeout(expiry);
    active=next;
    if(next)expiry=setTimeout(()=>update(null),Math.min(2147483647,next.expires*1000-Date.now()));
    onUpdate(next);
  }
  async function refresh(){
    const seq=++epoch;
    const next=await load(products,fetch,Date.now,active);
    if(seq===epoch)update(next);
  }
  function clear(){++epoch;update(null);}
  return {refresh,clear};
}
