// Local maintenance only. The only remote operation is one bounded read of D1.
import {DatabaseSync} from 'node:sqlite';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {closeSync,fsyncSync,openSync,writeFileSync,readFileSync,readdirSync,lstatSync,unlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const limit=32*1024*1024;
const retention=7*86400000;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const magic=Buffer.from('CSB1');
const fields=['id','owner_id','version','created_at','updated_at','name','description','tag','items_json'];
const identity=fields.slice(0,5);

function validate(config,remote=true){
  if(!/^[0-9a-f]{32}$/i.test(config.account)||!uuid.test(config.database)||
    !/^[0-9a-f]{64}$/i.test(config.key)||(remote&&!config.token))throw Error('Invalid backup configuration');
}

async function readCurrent(config,columns,fetcher){
  validate(config);
  const url='https://api.cloudflare.com/client/v4/accounts/'+config.account+'/d1/database/'+config.database+'/query';
  // The seed emits a single all-null row with a zero count for an empty database.
  const sql='SELECT count(b.id) OVER () AS total, '+columns.map(c=>'b.'+c).join(', ')+
    ' FROM (SELECT 1) seed LEFT JOIN saved_baskets b ON EXISTS '+
    '(SELECT 1 FROM basket_accounts a WHERE a.id=b.owner_id) LIMIT 10001';
  const res=await fetcher(url,{method:'POST',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},
    body:JSON.stringify({sql}),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error('D1 unavailable');
  let bytes=0;
  const chunks=[];
  for await(const chunk of res.body){
    bytes+=chunk.length;
    if(bytes>limit)throw Error('D1 response too large');
    chunks.push(chunk);
  }
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const result=data.result?.[0],rows=result?.results;
  if(data.success!==true||data.result?.length!==1||result?.success!==true||result.meta?.rows_written!==0||
     result.meta?.served_by_primary!==true||!Array.isArray(rows)||!rows.length||rows.length>10000){
    throw Error('Missing or incomplete primary inventory');
  }
  if(rows.length===1&&rows[0].total===0&&columns.every(c=>rows[0][c]===null))return [];
  const seen=new Set();
  return rows.map(row=>{
    if(row.total!==rows.length||!uuid.test(row.id)||seen.has(row.id)||!/^[a-zA-Z0-9_-]{43}$/.test(row.owner_id)||
       ![row.version,row.created_at,row.updated_at].every(Number.isSafeInteger)||row.version<1||
       !columns.every(key=>row[key]!==undefined))throw Error('Invalid basket inventory');
    seen.add(row.id);
    return Object.fromEntries(columns.map(c=>[c,row[c]]));
  });
}

function associated(config){
  return Buffer.from('ChicShuk/baskets/v1/'+config.account+'/'+config.database);
}
function seal(config,payload){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',Buffer.from(config.key,'hex'),iv);
  cipher.setAAD(associated(config));
  const body=cipher.update(JSON.stringify(payload),'utf8');
  return Buffer.concat([magic,iv,body,cipher.final(),cipher.getAuthTag()]);
}
function unseal(config,path){
  const info=lstatSync(path);
  if(!info.isFile()||info.size<32||info.size>limit+1024)throw Error('Invalid archive size');
  const bytes=readFileSync(path);
  if(!bytes.subarray(0,4).equals(magic))throw Error('Unknown archive');
  const cipher=createDecipheriv('aes-256-gcm',Buffer.from(config.key,'hex'),bytes.subarray(4,16));
  cipher.setAAD(associated(config));
  cipher.setAuthTag(bytes.subarray(-16));
  const payload=JSON.parse(Buffer.concat([cipher.update(bytes.subarray(16,-16)),cipher.final()]).toString('utf8'));
  if(!Number.isSafeInteger(payload.time)||!Array.isArray(payload.rows))throw Error('Invalid snapshot');
  return payload;
}

function reconstruct(rows,output){
  const db=new DatabaseSync(':memory:');
  try{
    db.exec('PRAGMA foreign_keys=ON; PRAGMA temp_store=MEMORY');
    for(const file of ['0001.sql','0002.sql']){
      db.exec(readFileSync(new URL('../migrations/saved-baskets/'+file,import.meta.url),'utf8'));
    }
    const account=db.prepare('INSERT OR IGNORE INTO basket_accounts (id) VALUES (?)');
    const insert=db.prepare('INSERT INTO saved_baskets ('+fields.join(',')+') VALUES ('+fields.map(()=>'?').join(',')+')');
    for(const row of rows){
      account.run(row.owner_id);
      insert.run(...fields.map(c=>row[c]));
    }
    if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get()){
      throw Error('Quarantine integrity check failed');
    }
    if(output){
      // Reserve an empty file exclusively. VACUUM INTO accepts an empty destination.
      closeSync(openSync(output,'wx',0o600));
      try{db.prepare('VACUUM INTO ?').run(resolve(output));}
      catch(error){unlinkSync(output);throw error;}
    }
  }finally{db.close();}
}

export function maintain(config,time=Date.now(),verify=true){
  validate(config,false);
  let skipped=0,verifiedCopies=0;
  for(const name of readdirSync(config.directory)){
    const match=/^csb-(\d{13})-[0-9a-f]{16}\.enc$/.exec(name);
    if(!match||(!verify&&Number(match[1])>time-retention))continue;
    const path=join(config.directory,name);
    let snapshot;
    try{snapshot=unseal(config,path);}
    catch{skipped++;continue;} // Corrupt and foreign archives need explicit review.
    if(snapshot.time!==Number(match[1])){skipped++;continue;}
    if(snapshot.time<=time-retention)unlinkSync(path);
    else {
      reconstruct(snapshot.rows);
      verifiedCopies++;
    }
  }
  return {skipped,verifiedCopies};
}

export async function backup(config,fetcher=fetch,time=Date.now()){
  validate(config);
  // Retention applies even if the upcoming D1 request fails.
  const {skipped}=maintain(config,time,false);
  const rows=await readCurrent(config,fields,fetcher);
  const path=join(config.directory,'csb-'+time+'-'+randomBytes(8).toString('hex')+'.enc');
  const bytes=seal(config,{time,rows});
  const fd=openSync(path,'wx',0o600);
  try{writeFileSync(fd,bytes);fsyncSync(fd);}
  finally{closeSync(fd);}
  const saved=unseal(config,path);
  reconstruct(saved.rows);
  return {path,count:rows.length,skipped};
}

export async function restore(config,path,output,fetcher=fetch){
  validate(config);
  const {rows}=unseal(config,path);
  const current=new Map((await readCurrent(config,identity,fetcher)).map(row=>[row.id,row]));
  const allowed=rows.filter(row=>identity.every(k=>current.get(row.id)?.[k]===row[k]));
  if(!allowed.length&&current.size&&rows.length)throw Error('No verified matches');
  reconstruct(allowed,output);
  return {restored:allowed.length,excluded:rows.length-allowed.length};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [command,directory,file,output,...extra]=process.argv.slice(2);
  const env=process.env;
  const config={account:env.CSB_ACCOUNT,database:env.CSB_DATABASE,token:env.CSB_TOKEN,key:env.CSB_KEY,directory};
  try{
    if(command==='maintain'&&directory&&!file){
      const check=maintain(config);
      console.log(JSON.stringify(check));
      if(check.skipped)process.exitCode=2;
    }else if(command==='backup'&&directory&&!file){
      const {count,skipped}=await backup(config);
      console.log(JSON.stringify({verified:count,retentionWarnings:skipped}));
      if(skipped)process.exitCode=2;
    }else if(command==='quarantine'&&directory&&file&&output&&!extra.length){
      console.log(JSON.stringify(await restore(config,join(directory,file),output)));
    }else throw Error('Invalid arguments');
  }catch{
    console.error('Basket recovery operation stopped. Check credentials, inventory, archive and destination.');
    process.exitCode=1;
  }
}
