import reviewed from './equivalence-data.mjs';

const brands={
  yotvataBottle:['יטבתה בבקבוק','Yotvata bottle','יוטבתה','יוטבטה','יטבתה'],
  tnuvaMehadrin:['תנובה מהדרין בקרטון','Tnuva Mehadrin carton'],
  tnuvaCarton:['תנובה בקרטון','Tnuva carton'],
  taraCarton:['טרה בקרטון','Tara carton'],
  leser:['מ. לסר','M. Leser','מ.לסר','לסר','מלסר','מ לסר','Leser'],
  biton:['אברהם ביטון','Avraham Biton'],
  galil:['ביצי הגליל','Galil Eggs'],
  tnuvot:['תנובת הגליל','Tnuvat HaGalil'],
  gliksman:['גליקסמן','Gliksman'],
  rami:['רמי לוי','Rami Levy'],
  sugat:['סוגת','Sugat'],
  stybel:['שטיבל','Stybel'],
  selected:['סלקטד','Selected','מיה','Maya'],
  shkedia:['שקדיה','Shkedia'],
  taaman:['טעמן','Taaman'],
  daawat:['דאווט','Daawat','דאוואט'],
  sunfrost:['סנפרוסט','Sunfrost'],
  willifood:['ויליפוד','Willi Food','וילי פוד'],
  williger:['ויליגר','Williger'],
  beitHashita:['בית השיטה','Beit Hashita'],
  alumot:['אלומות','Alumot'],
  haofe:['האופה','HaOfe'],
  niflaot:['נפלאות','Niflaot'],
  maya:['מיה','Maya'],
  hanamal:['הנמל','Hanamal'],
  maimons:['מיימונס','Maimons','מימונס']
};
const members=new Map(), products=new Map(), groups=new Map();
const optInMembers=new Map();
export const optInGroups=[];
for(const [key,he,en,entries,mode] of reviewed){
  const family=key && {id:'family:'+key,he,en,ids:entries.map(([sku])=>sku)};
  if(mode==='opt-in')optInGroups.push(family);
  else if(family)groups.set(family.id,family);
  for(const [sku,brand,flag] of entries){
    const names=brands[brand]||[];
    products.set(sku,{
      he:brand?he+' · '+names[0]:he,
      en:brand?en+' · '+names[1]:en,
      terms:[he,en,...names],
      warning:flag==='warning'
    });
    if(!family||entries.length<2)continue;
    // A target-only alternative cannot give up a protected feature (Mehadrin)
    // through the basket-wide switch. Opt-in groups are never catalog families.
    if(mode==='opt-in'){
      if(flag!=='target')optInMembers.set(sku,family);
    }else members.set(sku,family);
  }
}
export const families=[...groups.values()];
export const familyForSku=id=>members.get(String(id));
export const swapFamilyForSku=id=>optInMembers.get(String(id))||familyForSku(id);
export const skuInfo=id=>products.get(String(id));

// Keep each opt-in bound to both its original SKU and its audited equivalence group.
// A changed or retired group must never transfer consent to another group.
export function swapKey(sku){
  const group=swapFamilyForSku(sku);
  if(!group||group.ids.length<2||!group.ids.includes(sku)||group.ids.some(id=>skuInfo(id)?.warning))return null;
  return 'swap:'+sku+':'+group.id.slice(7);
}
export const originalSku=id=>/^swap:(\d{8,14}):[a-z0-9-]+$/.exec(id)?.[1];
export function familyById(id){
  const sku=originalSku(id);
  if(!sku)return groups.get(id);
  if(swapKey(sku)===id)return {...swapFamilyForSku(sku),id,original:sku};
}
export function unpackSwaps(source){
  const allowed=new Set();
  const items=Object.fromEntries(Object.entries(source).map(([id,qty])=>{
    const sku=originalSku(id);
    if(sku&&swapKey(sku)===id)allowed.add(sku);
    return [sku||id,qty];
  }));
  return {items,allowed};
}
export function packSwaps(items,allowed){
  return Object.fromEntries(Object.entries(items).map(([id,qty])=>[
    allowed.has(id)?swapKey(id)||id:id,qty
  ]));
}

// Compare merchandise subtotals within this result only. No inferred missing prices.
export function swapSummary({store,complete,totalAgorot},scope){
  let count=0,saved=0;
  let comparable=complete&&!(store.channel==='online'&&store.minimumAgorot>totalAgorot);
  for(const [id,quantity] of Object.entries(scope)){
    const original=originalSku(id),selected=store.selectedSkus?.[id];
    if(!original||!selected||selected===original)continue;
    count++;
    const quote=store.originalQuotes?.[id],unit=store.prices[id];
    if(!Number.isSafeInteger(quote?.amount)||!quote.date||!Number.isSafeInteger(unit)||unit<=0||quote.amount<=unit)comparable=false;
    else saved+=(quote.amount-unit)*quantity;
  }
  if(!count)return null;
  if(!comparable||!Number.isSafeInteger(totalAgorot+saved))return {count,before:null,saved:null};
  return {count,before:totalAgorot+saved,saved};
}
