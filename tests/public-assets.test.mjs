import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {previewServer} from '../scripts/preview.mjs';

test('preview keeps team documents private even when generated pages still exist in dist', async t => {
  previewServer.listen(0,'127.0.0.1');
  await once(previewServer,'listening');
  t.after(()=>previewServer.close());
  const origin='http://127.0.0.1:'+previewServer.address().port;
  for (const path of ['/project','/en/project/','/project/qa/','/project/team.css','/en/project/release/index.html',
                      '/project%2fdesign-system/','/%70roject/architecture/','/design-system/','/en/design-system/',
                      '/server/index.js','/.openai/hosting.json']) {
    const res = await fetch(origin+path,{redirect:'manual'});
    assert.equal(res.status,404,path);
  }
  for (const path of ['/','/nearby/','/en/saved-baskets/','/en/privacy/','/photo-credits/','/en/photo-credits/',
                      '/assets/brand.svg','/app.js','/styles.css','/manifest-he.webmanifest','/data/catalog.json',
                      '/data/places/NOTICE.txt']) {
    const res = await fetch(origin+path,{method:'HEAD'});
    assert.equal(res.status,200,path);
  }
});
