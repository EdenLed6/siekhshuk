// Build both attribution pages from the same image records and licence URLs.
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {displayName} from '../dist/english-data.mjs';

const dist=new URL('../dist/',import.meta.url);
const read=async name=>JSON.parse(await readFile(new URL('data/'+name+'.json',dist),'utf8'));
const [catalog,starterPhotos,produce,producePhotos]=await Promise.all(
  ['catalog','photo-provenance','produce','produce-photo-provenance'].map(read)
);
const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function link(url,label) {
  const parsed=new URL(url);
  if(!['https:','http:'].includes(parsed.protocol))throw Error('Unexpected photo attribution URL');
  return '<a href="'+escape(url)+'">'+escape(label)+'</a>';
}

for(const lang of ['he','en']){
  const english=lang==='en';
  const t=(he,en)=>english?en:he;
  const name=value=>english?displayName(value):value;
  const brand=t('שיקשוק','SiekhShuk');
  const title=t('צילומי המוצרים','Product photo credits');
  const entries=catalog.products.filter(product=>starterPhotos[product.id]).map(product=>{
    const photo=starterPhotos[product.id];
    const label=name(product.name), brand=name(product.brand);
    const fullName=brand && label!==brand && !label.startsWith(brand+' ') ? brand+' '+label : label;
    return '<li>'+escape(fullName)+' · '+escape(name(product.size))+' · '+link(photo.sourceUrl,name(photo.source))+'</li>';
  });
  const loose=produce.products.filter(product=>producePhotos[product.id]).map(product=>{
    const photo=producePhotos[product.id];
    const parts=[escape(name(product.name)),link(photo.sourceUrl||photo.imageUrl,photo.title||name(photo.source))];
    if(photo.author)parts.push(escape(photo.author));
    if(photo.licenseUrl){
      const path=new URL(photo.licenseUrl).pathname;
      const licence=path.startsWith('/publicdomain/')?t('נחלת הכלל','Public domain'):'CC '+path.split('/licenses/')[1].split('/').filter(Boolean).join(' ').toUpperCase();
      parts.push(link(photo.licenseUrl,licence));
    }
    if(photo.edits){
      const edits=photo.edits==='הקטנה והמרה ל־WebP'?t(photo.edits,'Resized and converted to WebP'):name(photo.edits);
      parts.push(escape(edits));
    }
    return '<li>'+parts.join(' · ')+'</li>';
  });
  const dir=english?'ltr':'rtl', home='/?lang='+lang;
  const toggle=english?'<a href="/photo-credits/?lang=he" lang="he" hreflang="he" aria-label="Switch to Hebrew">עברית</a>':'<a href="/en/photo-credits/?lang=en" lang="en" hreflang="en" aria-label="Switch to English">English</a>';
  const output=new URL((english?'en/':'')+'photo-credits/',dist);
  await mkdir(output,{recursive:true});
  await writeFile(new URL('index.html',output),`<!doctype html>
<html lang="${lang}" dir="${dir}">
<head><meta charset="utf-8"><script src="/language.js"></script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · ${brand}</title>
<link rel="icon" href="/assets/brand.svg"><link rel="stylesheet" href="/photo-credits/credits.css">
</head><body>
<header><a href="${home}">${t('חזרה לשיקשוק','Back to SiekhShuk')}</a>${toggle}</header>
<main><h1>${title}</h1>
<p>${t('תמונות האריזות משויכות לברקוד המוצר. תמונות הנפתחות בעת החיפוש מגיעות מקטלוגי רמי לוי, שופרסל, Open Food Facts ו־Zoozola. זכויות הצילום והעיצוב שמורות לבעלי הזכויות. ייתכן שמראה האריזה השתנה.','Package photos are matched to each product by barcode. Search photos come from the Rami Levy, Shufersal, Open Food Facts and Zoozola catalogs. Image and packaging design rights remain with their respective owners. A product’s packaging may have changed.')}</p>
<p>${t('צילומי קהילת','Community photographs from')} ${link('https://world.openfoodfacts.org/','Open Food Facts')} ${t('מופצים ברישיון','are available under')} ${link('https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0')}.</p>
<p><a href="/data/search-photo-provenance.json">${t('מקורות התמונות השמורות למוצרי חיפוש, לפי ברקוד','Sources for cached search photos, by barcode (JSON)')}</a></p>
<h2>${t('מוצרי הפתיחה','Featured products')}</h2>
<ul>${entries.join('\n')}</ul>
<h2>${t('צילומי המחשה לפירות וירקות לפי משקל','Representative photos for produce sold by weight')}</h2>
<ul>${loose.join('\n')}</ul></main></body></html>
`);
}
