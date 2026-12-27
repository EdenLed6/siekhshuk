// Keep the original public URLs and anchors and link to the reviewed image credits.
import {mkdir,writeFile} from 'node:fs/promises';
import {departmentArt} from '../dist/department-art.mjs';

const dist=new URL('../dist/',import.meta.url);
for(const lang of ['he','en']){
  const english=lang==='en';
  const t=(he,en)=>english?en:he;
  const brand=t('שיקשוק','ChicShuk');
  const title=t('איורי מוצרים','Product illustrations');
  const sections=[
    ['featured','eggs',t('מוצרים ארוזים','Packaged goods'),
      t('חלק מהאיורים מבוססים על צורת האריזה וגווניה. אחרים משותפים למספר מותגים. בדקו את הברקוד, הכמות ופרטי המוצר על האריזה עצמה.',
        'Some illustrations reflect the shape and colors of a specific pack. Others are shared across brands. Check the barcode, quantity and product information on the actual package.')],
    ['produce','fruit',t('פירות וירקות','Fruit and vegetables'),
      t('הדימוי עוזר לזהות את סוג הפרי או הירק. כדי להשוות מחירים, בדקו אם המחיר הוא לקילוגרם, ליחידה או לאריזה.',
        'The image helps identify the type of fruit or vegetable. When comparing prices, check whether the price is per kilogram, per item or per pack.')],
    ['search','pantry',t('חיפוש מוצר','Finding a product'),
      t('מחפשים אריזה מסוימת? אפשר לחפש לפי שם המוצר והמותג או להזין את הברקוד שעל האריזה.',
        'Looking for a specific pack? Search by product name and brand or enter the barcode printed on the pack.')]
  ];
  const home=english?'/en/':'/';
  const toggle=english?'<a href="/photo-credits/?lang=he" lang="he" hreflang="he" aria-label="Switch to Hebrew">עברית</a>':'<a href="/en/photo-credits/?lang=en" lang="en" hreflang="en" aria-label="Switch to English">English</a>';
  const output=new URL(home.slice(1)+'photo-credits/',dist);
  await mkdir(output,{recursive:true});
  await writeFile(new URL('index.html',output),`<!doctype html>
<html lang="${lang}" dir="${english?'ltr':'rtl'}">
<head><meta charset="utf-8"><script src="/language.js"></script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · ${brand}</title>
<link rel="icon" href="/assets/brand.svg"><link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/notices.css"><script defer src="/notices.js"></script>
</head><body id="top" class="notice-page">
<header><a class="notice-return" href="${home}?lang=${lang}">${t('חזרה לשיקשוק','Back to ChicShuk')}</a>${toggle}</header>
<main><h1>${title}</h1>
<p><a href="/assets/pack-cards/credits.json" download>${t('הורדת מקורות הצילומים, הייחוס והרישיונות לפי מוצר','Download photo sources, credits and licenses by product')} (JSON)</a></p>
<p class="intro"><strong>${t('להמחשה בלבד','For illustration only')}.</strong> ${t('שיקשוק מציג צילומים מייצגים, הדמיות שנוצרו בבינה מלאכותית ואיורים לפי סוג המוצר. המוצר והאריזה בפועל עשויים להיראות אחרת.','ChicShuk uses representative photos, AI-generated renderings and illustrations by product type. The actual product and packaging may look different.')}</p>
<nav class="notice-toc" aria-label="${t('בעמוד זה','On this page')}">${sections.map(([id,,label])=>'<a href="#'+id+'">'+label+'</a>').join('')}<a href="/assets/visuals/credits.txt">${t('מקורות ורישיונות','Sources and licenses')}</a></nav>
${sections.map(([id,art,label,description])=>`<section id="${id}" class="art-example" tabindex="-1">
${departmentArt(art)}
<div><h2>${label}</h2><p>${description}</p></div>
</section>`).join('\n')}
<p><a href="/assets/visuals/credits.txt">${t('שמות הצלמים, מקורות ורישיונות','Photographers, sources and licenses')}</a></p>
</main>
<footer><nav aria-label="${t('ניווט בתחתית העמוד','Footer navigation')}">
<a href="#top">${t('לתחילת העמוד','Back to top')}</a>
<a href="${home}">${t('חזרה לקניות','Back to shopping')}</a>
<a href="${home}privacy/">${t('פרטיות ואחסון','Privacy and storage')}</a>
<a href="${home}terms/">${t('תנאי שימוש','Terms of use')}</a>
<a href="${home}accessibility/">${t('הצהרת נגישות','Accessibility statement')}</a>
</nav></footer></body></html>
`);
}
