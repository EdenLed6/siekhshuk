import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const dist = new URL('../dist/', import.meta.url);
const read = path => readFile(new URL(path, dist), 'utf8');

test('both photo credit pages attribute every featured, produce and stored search image', async () => {
  const featured = Object.values(JSON.parse(await read('data/photo-provenance.json')));
  const produce = Object.values(JSON.parse(await read('data/produce-photo-provenance.json')));
  const search = Object.values(JSON.parse(await read('data/search-photo-provenance.json')));
  const photos = [...featured, ...produce, ...search];
  const urls = photos.flatMap(photo => [photo.sourceUrl || photo.imageUrl, photo.licenseUrl].filter(Boolean));
  urls.sort();

  for (const lang of ['he', 'en']) {
    const html = await read((lang === 'en' ? 'en/' : '') + 'photo-credits/index.html');
    const rows = [...html.matchAll(/<li(?: id="barcode-\d+")?>(.*?)<\/li>/gs)].map(match => match[1]);
    assert.equal(rows.length, photos.length);
    const links = rows.flatMap(row => [...row.matchAll(/href="([^"]+)"/g)].map(match => match[1].replaceAll('&amp;', '&')));
    assert.deepEqual(links.sort(), urls);
    if (lang === 'en') {
      for (const row of rows) assert.doesNotMatch(row.replace(/<[^>]+>/g, ''), /[א-ת]/);
    }
  }
});

test('each search barcode identifies its own product and original source in both languages',async()=>{
  const records=JSON.parse(await read('data/search-photo-provenance.json'));
  assert.ok(Object.keys(records).length>0);
  for(const lang of ['he','en']){
    const html=await read((lang==='en'?'en/':'')+'photo-credits/index.html');
    assert.match(html,/href="\/data\/search-photo-provenance\.json"/);
    const rows=[...html.matchAll(/<li id="barcode-(\d+)">(.*?)<\/li>/gs)];
    assert.equal(rows.length,Object.keys(records).length);
    const seen=new Set();
    for(const [,id,row] of rows){
      const source=records[id];
      assert.ok(source&&!seen.has(id),id);
      seen.add(id);
      assert.ok(row.includes('<bdi dir="ltr">'+id+'</bdi>'));
      const url=source.sourceUrl.replaceAll('&','&amp;');
      const provider=lang==='en'&&source.source==='רמי לוי'?'Rami Levy':source.source;
      assert.ok(row.includes('href="'+url+'"')&&row.includes(provider),id);
      assert.ok(row.split(' · ')[0].trim(),id);
      if(lang==='en'&&source.name.startsWith('נייר טואלט'))assert.doesNotMatch(row,/\d+ (?:g|Gel)\b/);
      if(lang==='en'&&source.name.startsWith('2מב.שיניים'))assert.match(row,/toothbrushes/i);
      if(lang==='he')assert.ok(row.includes(source.name.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll("'",'&#39;')));
    }
  }
});

test('credits offer named navigation to each group, localized home and legal pages',async()=>{
  for(const prefix of ['/','/en/']){
    const html=await read(prefix.slice(1)+'photo-credits/index.html');
    const footer=html.match(/<footer>([\s\S]*?)<\/footer>/)?.[1]||'';
    assert.match(footer,/<nav aria-label="[^"]+">/);
    for(const path of ['','privacy/','terms/','accessibility/']){
      assert.ok(footer.includes('href="'+prefix+path+'"'),path);
    }
    for(const id of ['featured','produce','search','top']){
      assert.ok(html.includes('href="#'+id+'"')&&html.includes('id="'+id+'"'),id);
    }
  }
});
