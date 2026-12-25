import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {departmentArt} from '../dist/department-art.mjs';

const dist=new URL('../dist/',import.meta.url);
const read=path=>readFile(new URL(path,dist),'utf8');
const archive=async name=>JSON.parse(await read('data/'+name+'.json'));

// These archived records remain auditable independently of the published illustrations.
test('historical images retain source, licence and exact file identity',async()=>{
  const groups=await Promise.all(['photo-provenance','produce-photo-provenance','search-photo-provenance'].map(archive));
  for(const records of groups){
    assert.ok(Object.keys(records).length);
    for(const [id,record] of Object.entries(records)){
      assert.ok(record.source,id);
      assert.equal(new URL(record.sourceUrl||record.imageUrl).protocol,'https:',id);
      if(record.licenseUrl){
        assert.ok(record.author,id);
        assert.equal(new URL(record.licenseUrl).origin,'https://creativecommons.org',id);
      }
      const path=record.localPath||record.path;
      assert.match(path,/^\/assets\/(?:products|produce)\/[\w-]+\.(?:webp|jpg)$/i,id);
      const bytes=await readFile(new URL(path.slice(1),dist));
      assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256,id);
    }
  }
});

test('historical product and search records are linked to each exact barcode and provider',async()=>{
  const [featured,search,photos]=await Promise.all(['photo-provenance','search-photo-provenance','photos'].map(archive));
  const rows=[...Object.entries(featured),...Object.entries(search)];
  assert.equal(new Set(rows.map(([id])=>id)).size,rows.length);
  assert.equal(rows.length,Object.keys(photos).length);
  for(const [id,record] of rows){
    assert.match(id,/^\d{8,14}$/);
    assert.equal(photos[id],record.path,id);
    assert.equal(record.path.split('/').at(-1).split('.')[0],id);
    assert.ok(new URL(record.sourceUrl).pathname.includes(id),id);
    if(search[id])assert.ok(record.name?.trim(),id);
  }
});

test('public product illustrations use only original inline artwork and local navigation',async()=>{
  for(const lang of ['he','en']){
    const en=lang==='en';
    const html=await read((en?'en/':'')+'photo-credits/index.html');
    assert.ok(html.includes('<html lang="'+lang+'" dir="'+(en?'ltr':'rtl')+'">'));
    assert.ok(html.includes(en?'Product illustrations':'איורי מוצרים'));
    assert.ok(html.includes(en?'For illustration only':'להמחשה בלבד'));
    assert.ok(html.includes(en?'barcode':'ברקוד'));
    assert.ok(html.includes(en?'/photo-credits/?lang=he':'/en/photo-credits/?lang=en'));
    for(const kind of ['eggs','fruit','pantry'])assert.ok(html.includes(departmentArt(kind)),kind);
    assert.doesNotMatch(html,/<(?:img|image|picture|source|iframe)\b|\/(?:data|api|assets\/(?:products|produce))\/|provenance|barcode-\d|\.webp|\.jpe?g|Open Food Facts|Zoozola|Rami Levy|Shufersal/i);
    for(const [,path] of html.matchAll(/\b(?:src|href)="([^"]+)"/g)){
      assert.match(path,/^(?:\/(?!\/)|#)/,path);
    }
    if(en)assert.doesNotMatch(html.match(/<main>([\s\S]+?)<\/main>/)[1],/[א-ת]/);
  }
  assert.doesNotMatch(await read('photo-credits/credits.css'),/url\((?!\/assets\/fonts\/)|@import/i);
});

test('illustration pages retain named links to each section, localized home and legal pages',async()=>{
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
