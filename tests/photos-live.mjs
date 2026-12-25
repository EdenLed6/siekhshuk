// Offline audit of historical source files. Requires Python and Pillow.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {isPublicAsset} from '../scripts/public-assets.mjs';

const dist=new URL('../dist/',import.meta.url);
const data=async path=>JSON.parse(await readFile(new URL(path,dist),'utf8'));
const map=await data('data/photos.json');
const files=new Set();
const packages={};
for(const source of ['photo','search-photo','produce-photo']){
  const records=await data('data/'+source+'-provenance.json');
  for(const [id,record] of Object.entries(records)){
    const path=record.localPath||record.path;
    assert.match(path,/^\/assets\/(?:products|produce)\/[\w-]+\.(?:jpg|webp)$/);
    assert.equal(isPublicAsset(path),false,path);
    if(source!=='produce-photo'){
      assert.ok(path.includes(id),id);
      packages[id]=path;
    }
    const file=fileURLToPath(new URL(path.slice(1),dist));
    const bytes=await readFile(file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256,path);
    files.add(file);
  }
}
assert.deepEqual(packages,map);
assert.ok(files.size>0);
const python=`from PIL import Image
import json, sys
for path in json.load(sys.stdin.buffer):
    with Image.open(path) as im:
        im.load()
        if min(im.size)<32 or im.format not in ("JPEG", "PNG", "WEBP"):
            raise ValueError(path)
`;
const decoded=spawnSync(process.env.PYTHON||'python3',['-c',python],{input:JSON.stringify([...files]),encoding:'utf8'});
assert.ifError(decoded.error);
assert.equal(decoded.status,0,decoded.stderr);
console.log(JSON.stringify({verifiedArchiveFiles:files.size,publicPhotos:0}));
