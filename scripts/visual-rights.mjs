import {checkPackIndex} from './pack-index.mjs';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {visualKind,visualKeys} from '../dist/visual-library.mjs';

const dir=new URL('../dist/assets/visuals/',import.meta.url);
const licenses=new Map([
  ['CC0-1.0','https://creativecommons.org/publicdomain/zero/1.0/'],
  ['CC-BY-SA-3.0','https://creativecommons.org/licenses/by-sa/3.0/'],
  ['CC-BY-SA-4.0','https://creativecommons.org/licenses/by-sa/4.0/']
]);
const approvedPhotos=new Map([
  ['fresh-avocado',['Avocado.png','Tiia Monto','CC-BY-SA-4.0']],
  ['fresh-broccoli',['Broccoli.png','Tiia Monto','CC-BY-SA-3.0']],
  ['fresh-zucchini',['Zucchini2.png','Tiia Monto','CC-BY-SA-3.0']],
  ['fresh-blueberry',['Blueberries-In-Pack.jpg','Evan-Amos','CC0-1.0']],
  ['fresh-apple',['Honeycrisp-Apple.jpg','Evan-Amos','CC0-1.0']]
]);

// The ledger records a human review, not a license inferred from a host name.
// A weekly job can use the reviewed bytes but cannot enroll a new resource.
export function validateVisuals(ledger,folder=dir){
  checkPackIndex(ledger);
  const {assets,sources,reviewed}=ledger;
  const files=new Set(readdirSync(folder));
  files.delete('credits.txt');
  const used=new Set();
  if(!/^\d{4}-\d\d-\d\d$/.test(reviewed)||Object.keys(assets).length!==visualKeys.length)throw Error('Missing visual review');
  for(const key of visualKeys){
    const name=key+'.webp';
    const entry=assets[key],source=sources[entry?.source];
    const kind=visualKind(key);
    if(!files.delete(name)||!source||source.type!==kind||!source.edits||!/^[a-f0-9]{64}$/.test(source.original))throw Error('Unreviewed visual: '+key);
    used.add(entry.source);
    if(kind==='photo'){
      const [title,creator,license]=approvedPhotos.get(key)||[];
      if(!title||entry.source!==key||source.creator!==creator||source.title!==title||license!==source.license||
          source.source!=='https://commons.wikimedia.org/wiki/File:'+title)throw Error('Photo permission mismatch: '+key);
    }else if(kind!=='render'||source.license!=='generated'||source.creator!=='ChicShuk / OpenAI ImageGen'||
        source.source!=='https://openai.com/policies/terms-of-use/'||!/^studio-\d+$/.test(entry.source)){
      throw Error('Unknown origin: '+key);
    }
    const data=readFileSync(new URL(name,folder));
    if(data.toString('ascii',8,12)!=='WEBP'||createHash('sha256').update(data).digest('hex')!==entry.sha256)throw Error('Changed visual: '+key);
  }
  if(files.size||used.size!==Object.keys(sources).length)throw Error('Unexpected visual assets or sources');
  const lines=['ChicShuk | תמונות להמחשה בלבד | Representative images only',
    'Original unbranded illustrations generated for ChicShuk with OpenAI ImageGen.',
    'Wikimedia Commons photos and their resized WebP versions retain the license listed below.',
    'צילומים מוויקישיתוף הוקטנו והומרו לפורמט WebP. כל צילום מופץ באותו רישיון שמופיע לצדו.',''];
  for(const [key] of approvedPhotos){
    const s=sources[key];
    lines.push(key+'.webp | '+s.title+' | '+s.creator,s.source,s.license+' '+licenses.get(s.license),'');
  }
  return lines.join('\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const credits=validateVisuals(JSON.parse(readFileSync(new URL('../docs/visual-rights.json',import.meta.url))));
  const file=new URL('credits.txt',dir);
  if(process.argv.includes('--write-credits'))writeFileSync(file,credits);
  else if(readFileSync(file,'utf8').replaceAll('\r\n','\n')!==credits)throw Error('Update visual credits');
  console.log('Verified '+visualKeys.length+' reviewed visuals and '+approvedPhotos.size+' photo credits');
}
