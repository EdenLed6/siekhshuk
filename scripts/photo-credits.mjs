// Keep the original public URLs and anchors and link to the reviewed image credits.
import {mkdir,writeFile} from 'node:fs/promises';
import {departmentArt} from '../dist/department-art.mjs';

const dist=new URL('../dist/',import.meta.url);
for(const lang of ['he','en']){
  const english=lang==='en';
  const t=(he,en)=>english?en:he;
  const brand=t('שיקשוק','ChicShuk');
  const title=t('תמונות ואיורי מוצרים','Product images and illustrations');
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
<script type="module" src="/off-credits.mjs"></script>
</head><body id="top" class="notice-page">
<header><a class="notice-return" href="${home}?lang=${lang}">${t('חזרה לשיקשוק','Back to ChicShuk')}</a>${toggle}</header>
<main><h1>${title}</h1>
<p class="intro"><strong>${t('להמחשה בלבד','For illustration only')}.</strong> ${t('שיקשוק מציג צילומים מייצגים, הדמיות שנוצרו בבינה מלאכותית ואיורים לפי סוג המוצר. המוצר והאריזה בפועל עשויים להיראות אחרת.','ChicShuk uses representative photos, AI-generated renderings and illustrations by product type. The actual product and packaging may look different.')}</p>
<nav class="notice-toc" aria-label="${t('בעמוד זה','On this page')}">${sections.map(([id,,label])=>'<a href="#'+id+'">'+label+'</a>').join('')}<a href="#off">Open Food Facts</a><a href="/assets/visuals/credits.txt">${t('מקורות ורישיונות','Sources and licenses')}</a></nav>
${sections.map(([id,art,label,description])=>`<section id="${id}" class="art-example" tabindex="-1">
${departmentArt(art)}
<div><h2>${label}</h2><p>${description}</p></div>
</section>`).join('\n')}
<p><a href="/assets/visuals/credits.txt">${t('שמות הצלמים, מקורות ורישיונות','Photographers, sources and licenses')}</a></p>
<section id="off" tabindex="-1" aria-labelledby="off-heading">
<h2 id="off-heading" dir="ltr">Open Food Facts</h2>
<p id="off-note">${t('אין כרגע רשומות מוצגות ממקור זה.','There are currently no records shown from this source.')}</p>
<div id="off-index" hidden>
<label for="off-search">${t('חיפוש לפי ברקוד, מזהה תמונה או שם מוצר','Find a barcode, image ID or product name')}</label>
<input id="off-search" dir="auto" type="search" autocomplete="off" maxlength="120" aria-controls="off-results">
<p role="status" id="off-count"></p>
<div id="off-results"></div>
<button id="off-more" type="button" hidden>${t('הצגת תוצאות נוספות','Show more results')}</button>
<a id="off-download" download hidden>${t('הורדת גרסת הנתונים המוצגת (JSON)','Download this data version (JSON)')}</a>
</div>
<p>${t('הרישיונות של','Licenses for')} <a href="https://world.openfoodfacts.org/" rel="noreferrer">Open Food Facts</a></p>
<ul>
<li>${t('המאגר','Database')} <a href="https://opendatacommons.org/licenses/odbl/1-0/" rel="noreferrer">ODbL 1.0</a></li>
<li>${t('תוכן הרשומות','Individual contents')} <a href="https://opendatacommons.org/licenses/dbcl/1-0/" rel="noreferrer">DbCL 1.0</a></li>
<li>${t('צילומי הקהילה','Contributor photographs')} <a href="https://creativecommons.org/licenses/by-sa/3.0/" rel="noreferrer">CC BY-SA 3.0</a></li>
</ul>
<p>${t('התמונות להמחשה בלבד. האריזה בפועל עשויה להיות שונה. הזכויות בסימני המסחר וביצירות שעל האריזות שייכות לבעליהן. הצגת המוצרים אינה מעידה על חסות או שותפות.','Images are illustrative. Actual packaging may differ. Trademarks and packaging artwork belong to their respective rights holders. Product display does not imply sponsorship or partnership.')}</p>
<p>${t('לדיווח על טעות או בקשה להסרה, שלחו ברקוד או מזהה תמונה לכתובת','To report an error or request removal, send the barcode or image ID to')} <a href="mailto:chic.shuk.inquiries@gmail.com"><bdi dir="ltr">chic.shuk.inquiries@gmail.com</bdi></a></p>
</section>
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
