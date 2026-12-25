// Build both attribution pages from the same image records and licence URLs.
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {displayName} from '../dist/english-data.mjs';

const dist=new URL('../dist/',import.meta.url);
const read=async name=>JSON.parse(await readFile(new URL('data/'+name+'.json',dist),'utf8'));
const [catalog,starterPhotos,produce,producePhotos,searchPhotos]=await Promise.all(
  ['catalog','photo-provenance','produce','produce-photo-provenance','search-photo-provenance'].map(read)
);
const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
// Source captions often truncate units. Use a product description and the exact barcode.
const descriptions=[
  ['נייר טואלט','Toilet paper'],['נוזל כלים','Dishwashing liquid'],
  ['חלב נטול לקטז','Lactose-free milk'],['חלב וניל','Vanilla milk'],['חלב עיזים','Goat milk'],
  ['חלב תנובה עמיד','UHT milk'],['חלב','Milk'],['חיתולים','Diapers'],['שמפו','Shampoo'],
  ['קפה טורקי','Turkish coffee'],['קפה נמס','Instant coffee'],['במבה','Bamba'],
  ['טונה במי מלח','Tuna in brine'],['טונה בשמן זית','Tuna in olive oil'],['טונה','Tuna'],
  ['שמן זית','Olive oil'],['לחם','Bread'],['שוקולד חלב','Milk chocolate'],['שוקולד','Chocolate'],
  ['פסטה','Pasta'],['אורז בסמטי','Basmati rice'],['אורז ועדשים+טונה','Rice with lentils and tuna'],
  ['10 תחבושות לשתן','Incontinence pads'],['100%המבורגר','Hamburgers'],['10מטליות רצפה','Floor wipes'],
  ['10פיתות כוסמין','Spelt pita bread'],['10פיתות מחמצת','Sourdough pita bread'],
  ['11 חיתולי שחיה','Swim diapers'],['20 תחבושות','Pads'],['2מב.שיניים','Toothbrushes']
];
function link(url,label,accessibleName='') {
  const parsed=new URL(url);
  if(!['https:','http:'].includes(parsed.protocol))throw Error('Unexpected photo attribution URL');
  const context=accessibleName?' aria-label="'+escape(accessibleName)+'"':'';
  return '<a href="'+escape(url)+'"'+context+'>'+escape(label)+'</a>';
}

for(const lang of ['he','en']){
  const english=lang==='en';
  const t=(he,en)=>english?en:he;
  const name=value=>english?displayName(value):value;
  const brand=t('שיקשוק','ChicShuk');
  const title=t('צילומי המוצרים','Product photo credits');
  const entries=catalog.products.filter(product=>starterPhotos[product.id]).map(product=>{
    const photo=starterPhotos[product.id];
    const label=name(product.name), brand=name(product.brand);
    const fullName=brand && label!==brand && !label.startsWith(brand+' ') ? brand+' '+label : label;
    return '<li>'+escape(fullName)+' · '+escape(name(product.size))+' · '+link(photo.sourceUrl,name(photo.source))+'</li>';
  });
  function credit(parts,photo){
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
    return parts.join(' · ');
  }
  const loose=produce.products.filter(product=>producePhotos[product.id]).map(product=>{
    const photo=producePhotos[product.id];
    const parts=[escape(name(product.name)),link(photo.sourceUrl||photo.imageUrl,photo.title||name(photo.source))];
    return '<li>'+credit(parts,photo)+'</li>';
  });
  const search=Object.entries(searchPhotos).sort(([a],[b])=>a.localeCompare(b,'en')).map(([code,photo])=>{
    if(!/^\d{8,14}$/.test(code)||!photo.name||!photo.source)throw Error('Incomplete search photo metadata');
    const product=english?descriptions.find(([prefix])=>photo.name.startsWith(prefix))?.[1]||name(photo.name):photo.name;
    const provider=name(photo.source);
    const parts=[escape(product),'<bdi dir="ltr">'+code+'</bdi>',
      link(photo.sourceUrl,provider,[provider,product,code].join(' · '))];
    return '<li id="barcode-'+code+'">'+credit(parts,photo)+'</li>';
  });
  const dir=english?'ltr':'rtl', home=english?'/en/':'/';
  const toggle=english?'<a href="/photo-credits/?lang=he" lang="he" hreflang="he" aria-label="Switch to Hebrew">עברית</a>':'<a href="/en/photo-credits/?lang=en" lang="en" hreflang="en" aria-label="Switch to English">English</a>';
  const output=new URL((english?'en/':'')+'photo-credits/',dist);
  await mkdir(output,{recursive:true});
  await writeFile(new URL('index.html',output),`<!doctype html>
<html lang="${lang}" dir="${dir}">
<head><meta charset="utf-8"><script src="/language.js"></script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · ${brand}</title>
<link rel="icon" href="/assets/brand.svg"><link rel="stylesheet" href="/photo-credits/credits.css">
</head><body id="top">
<header><a href="${home}">${t('חזרה לשיקשוק','Back to ChicShuk')}</a>${toggle}</header>
<main><h1>${title}</h1>
<nav aria-label="${t('חלקי העמוד','On this page')}"><a href="#featured">${t('מוצרי הפתיחה','Featured products')}</a><a href="#produce">${t('פירות וירקות','Produce')}</a><a href="#search">${t('לפי ברקוד','Photos by barcode')}</a></nav>
<p>${t('התמונות להמחשה בלבד. האריזה והמוצר בפועל עשויים להיראות אחרת. הרשימות כוללות את מקורות התמונות השמורות באתר. בזמן חיפוש עשויות להיטען תמונות נוספות מרמי לוי, שופרסל, Open Food Facts ו־Zoozola.','Photos are for illustration only. Actual products and packaging may look different. The lists cover photos stored on this site. Searches may load additional images from Rami Levy, Shufersal, Open Food Facts and Zoozola.')}</p>
<p>${t('קישור למקור התמונה אינו מעניק רשות להשתמש בה. זכויות הצילום והעיצוב שמורות לבעלי הזכויות.','A source link does not grant permission to reuse a photo. The respective owners retain the rights to the photos and packaging designs.')}</p>
<p>${t('צילומי קהילת','Community photographs from')} ${link('https://world.openfoodfacts.org/','Open Food Facts')} ${t('מופצים ברישיון','are available under')} ${link('https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0')}.</p>
<h2 id="featured">${t('מוצרי הפתיחה','Featured products')}</h2>
<ul>${entries.join('\n')}</ul>
<h2 id="produce">${t('צילומי המחשה לפירות וירקות לפי משקל','Representative photos for produce sold by weight')}</h2>
<ul>${loose.join('\n')}</ul>
<h2 id="search">${t('תמונות שמורות של מוצרי חיפוש לפי ברקוד','Stored search photos by barcode')}</h2>
<p>${t('כדי למצוא תמונה, חפשו את הברקוד בעמוד באמצעות הדפדפן. הקישור בשם הספק מוביל למקור התמונה.','Use your browser’s Find on Page to locate a barcode. Select the provider name to open the original source.')}</p>
<p><a href="/data/search-photo-provenance.json">${t('מקורות התמונות השמורות למוצרי חיפוש, לפי ברקוד (JSON)','Sources for cached search photos, by barcode (JSON)')}</a></p>
<ul>${search.join('\n')}</ul></main>
<footer><nav aria-label="${t('ניווט בתחתית העמוד','Footer navigation')}">
<a href="#top">${t('לתחילת העמוד','Back to top')}</a>
<a href="${home}">${t('חזרה לקניות','Back to shopping')}</a>
<a href="${home}privacy/">${t('פרטיות ואחסון','Privacy and storage')}</a>
<a href="${home}terms/">${t('תנאי שימוש','Terms of use')}</a>
<a href="${home}accessibility/">${t('הצהרת נגישות','Accessibility statement')}</a>
</nav></footer></body></html>
`);
}
