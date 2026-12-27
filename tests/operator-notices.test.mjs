import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

for(const lang of ['he','en']){
  const prefix=lang==='en'?'/en/':'/';
  const read=page=>readFileSync(new URL('../dist'+prefix+page+'/index.html',import.meta.url),'utf8');
  test(lang+' explains the private operator and separates administrative access from provider processing',()=>{
    const html=read('privacy');
    assert.match(html,lang==='en'?/private individual/:/מפעילה פרטית/);
    assert.match(html,lang==='en'?/administrative access to saved baskets/:/גישת ניהול לסלים שמורים/);
    assert.ok(html.includes('Cloudflare')&&html.includes('Google'));
    assert.match(html,/mailto:chic\.shuk\.inquiries@gmail\.com/);
    assert.doesNotMatch(html,/image providers|לתמונות ולספקים/);
  });
  test(lang+' links to local illustration details on each policy page',()=>{
    for(const page of ['privacy','terms','accessibility']){
      assert.ok(read(page).includes('href="'+prefix+'photo-credits/">'+(lang==='en'?'Product images and illustrations':'תמונות ואיורי מוצרים')+'</a>'),page);
    }
  });
}
