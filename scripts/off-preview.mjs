// Only imported by an explicit loopback preview. No write or remote fetch path.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,sep} from 'node:path';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const check=/^[a-f0-9]{64}$/;
export function loopback(req){
  return ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)&&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/.test(req.headers.host||'')&&
    (!req.headers.origin||req.headers.origin==='http://'+req.headers.host)&&
    !['cross-site','same-site'].includes(req.headers['sec-fetch-site']);
}

export function openProvider(base){
  const home=realpathSync(base);
  if(home===process.cwd()||home.startsWith(process.cwd()+sep))throw Error('Use a private directory outside the repository');
  const digestCache=new Map();
  function fileHash(path){
    const {mtimeNs,ctimeNs,size,ino}=statSync(path,{bigint:true});
    const stamp=[mtimeNs,ctimeNs,size,ino].join(':');
    if(digestCache.get(path)?.stamp!==stamp)digestCache.set(path,{stamp,value:hash(readFileSync(path))});
    return digestCache.get(path).value;
  }
  let previous;
  function current(){
    const active=JSON.parse(readFileSync(resolve(home,'active.json')));
    const {manifest,checks,assets}=active;
    if(!check.test(manifest.version)||!Number.isSafeInteger(manifest.expires)||manifest.expires*1000<=Date.now()||
       !Object.values(manifest.enabled).some(Boolean)||!checks['dist/data/assortment.json']||
       !checks['dist/data/product-identities.json']||active.policy!==fileHash(resolve(home,'policy.json')))return;
    for(const [path,digest] of Object.entries(checks)){
      if(path!=='source'&&!/^(?:dist\/(?:data\/)?|scripts\/)[\w.-]+\.(?:json|mjs|py)$/.test(path))return;
      if(fileHash(path==='source'?resolve(home,'source.json'):path)!==digest)return;
    }
    const dir=resolve(home,'versions',manifest.version);
    const database=resolve(dir,'database.json');
    if(fileHash(resolve(dir,'seal.json'))!==fileHash(resolve(home,'active.json'))||fileHash(database)!==active.database)return;
    for(const asset of assets){
      if(!/^[a-f0-9]{64}\.webp$/.test(asset)||fileHash(resolve(dir,'assets',asset))!==asset.slice(0,64))return;
    }
    if(previous?.version!==manifest.version){
      const local=JSON.parse(execFileSync(process.execPath,['--permission','--allow-fs-read=.','scripts/off-snapshot.mjs'],{maxBuffer:64*1024*1024}));
      const map=new Map();
      for(const p of local){
        const key=p.id.padStart(14,'0');
        map.set(key,map.has(key)?null:p);
      }
      const guards={};
      const db=JSON.parse(readFileSync(database));
      if(db.version!==manifest.version||db.expires!==manifest.expires||db.fixture!==manifest.fixture)return;
      for(const row of db.records){
        const p=map.get(row.code.padStart(14,'0'));
        if(!p||p.review||p.weighed||p.identityConflict||row.brand&&(p.brand||p.brandBlocked)||row.photo&&p.exactPhoto)return;
        guards[row.code]=[p.id,p.name,p.size,p.rawSource,p.fullName];
      }
      previous={version:manifest.version,guards};
    }
    return {active,dir,database,guards:previous};
  }
  // Build the local identity guard before listening. Keep request-time file and policy checks.
  try{current();}catch(error){
    console.warn('OFF preview unavailable at startup',error.code||error.name);
  }
  return (req,res,url)=>{
    const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff',
      'Cross-Origin-Resource-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow'};
    const fail=()=>res.writeHead(404,headers).end();
    if(!loopback(req)||!['GET','HEAD'].includes(req.method))return fail();
    try{
      const entry=current();
      if(!entry)return fail();
      const {active,dir,database,guards}=entry;
      let data,kind='application/json; charset=utf-8';
      if(url.pathname==='/off/manifest.json')data=JSON.stringify(active.manifest);
      else if(url.pathname.startsWith('/off/assets/')){
        const name=url.pathname.slice('/off/assets/'.length);
        if(!active.assets.includes(name))return fail();
        data=readFileSync(resolve(dir,'assets',name));
        if(hash(data)!==name.slice(0,64))return fail();
        kind='image/webp';
      }else if(url.searchParams.get('v')!==active.manifest.version)return fail();
      else if(url.pathname==='/off/database.json'){
        data=readFileSync(database);
        if(hash(data)!==active.database)return fail();
      }else if(url.pathname==='/off/guards.json')data=JSON.stringify(guards);
      else return fail();
      res.writeHead(200,{...headers,'Content-Type':kind});
      res.end(req.method==='HEAD'?undefined:data);
    }catch{return fail();}
  };
}
