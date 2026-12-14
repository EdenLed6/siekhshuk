import reviewed from './equivalence-data.mjs';

const brands={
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
for(const [key,he,en,entries] of reviewed){
  const family=key && {id:'family:'+key,he,en,ids:entries.map(([sku])=>sku)};
  if(family)groups.set(family.id,family);
  for(const [sku,brand,flag] of entries){
    const names=brands[brand]||[];
    products.set(sku,{
      he:brand?he+' · '+names[0]:he,
      en:brand?en+' · '+names[1]:en,
      terms:[he,en,...names],
      warning:flag==='warning'
    });
    if(family && entries.length>=2)members.set(sku,family);
  }
}
export const families=[...groups.values()];
export const familyById=id=>groups.get(id);
export const familyForSku=id=>members.get(String(id));
export const skuInfo=id=>products.get(String(id));
