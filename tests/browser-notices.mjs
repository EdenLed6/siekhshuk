import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

// Run against the public documents on disk with all external requests blocked.
export async function checkNotices(browser) {
  for (const language of ['he','en']) for (const width of [360,1280]) {
    const page=await browser.newPage({viewport:{width,height:820}});
    try {
      const origin='https://notices.test';
      const prefix=language==='en'?'en/':'';
      const pages=['privacy','terms','accessibility'].map(name=>prefix+name+'/index.html');
      const files=new Set([...pages,'styles.css','notices.css','assets/brand.svg']);
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        const path=url.pathname.slice(1);
        if(url.origin!==origin||!files.has(path))return route.abort();
        return route.fulfill({path:fileURLToPath(new URL('../dist/'+path,import.meta.url))});
      });
      for (const path of pages) {
        await page.goto(origin+'/'+path);
        const label=path+' at '+width;
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' overflow');
        assert.ok(await page.evaluate(()=>['styles.css','notices.css'].every(file=>
          [...document.styleSheets].some(sheet=>sheet.href?.endsWith('/'+file)&&sheet.cssRules.length))),label+' styles');
        const links=page.locator('a[href]');
        const count=await links.count();
        assert.ok(count>=3,label+' links');
        for (let i=0;i<count;i++) {
          await page.keyboard.press('Tab');
          assert.ok(await links.nth(i).evaluate(node=>node===document.activeElement),label+' Tab '+i);
        }
        await page.keyboard.press('Shift+Tab');
        assert.ok(await links.nth(count-2).evaluate(node=>node===document.activeElement),label+' reverse Tab');
      }
    } finally {await page.close();}
    console.log('Notice checks passed',language,width);
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const {chromium}=await import('playwright');
  const browser=await chromium.launch();
  try {await checkNotices(browser);} finally {await browser.close();}
}
