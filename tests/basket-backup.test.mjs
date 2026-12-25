import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes, randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {backup,restore} from '../scripts/basket-backup.mjs';

const day=86400000;
const at=Date.parse('2026-12-17T12:00:00Z');
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'basket-encryption-'));
  const source=new DatabaseSync(':memory:');
  t.after(()=>{source.close();rmSync(directory,{recursive:true,force:true});});
  for(const migration of ['0001.sql','0002.sql']){
    source.exec(readFileSync(new URL('../migrations/saved-baskets/'+migration,import.meta.url),'utf8'));
  }
  const config={directory,account:'0'.repeat(32),database:randomUUID(),token:'mock-token',key:randomBytes(32).toString('hex')};
  const fetcher=async(url,init)=>{
    assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+config.account+'/d1/database/'+config.database+'/query');
    assert.equal(init.redirect,'error');
    assert.equal(init.headers.Authorization,'Bearer '+config.token);
    const {sql}=JSON.parse(init.body);
    assert.match(sql,/^SELECT /);
    assert.doesNotMatch(sql,/basket_sessions|basket_login_flows|;|SELECT \*/i);
    const results=source.prepare(sql).all();
    return Response.json({success:true,result:[{success:true,results,meta:{rows_written:0,served_by_primary:true}}]});
  };
  const owner=()=>randomBytes(32).toString('base64url');
  const one=owner(),removed=owner(),empty=owner();
  for(const id of [one,removed,empty])source.prepare('INSERT INTO basket_accounts VALUES (?)').run(id);
  source.prepare('INSERT INTO basket_sessions VALUES (?,?,?)').run('session',one,at);
  source.exec("INSERT INTO basket_login_flows VALUES ('state','nonce','verifier','he',1234)");
  const ids=[randomUUID(),randomUUID(),randomUUID(),randomUUID()];
  for(const [i,id] of ids.entries()){
    source.prepare('INSERT INTO saved_baskets VALUES (?,?,?,?,?,?,?,?,?)')
      .run(id,i===3?removed:one,'Private family','{"7290000066318":2}',7,100,110,'משפחה','food');
  }
  const output=join(directory,'quarantine.sqlite');
  return {config,source,ids,removed,one,fetcher,output};
}

test('encrypted backup restores old contents only for confirmed current records without session material',async t=>{
  const {config,source,ids,removed,one,fetcher,output}=fixture(t);
  const {path,count}=await backup(config,fetcher,at);
  assert.equal(count,4);
  const bytes=readFileSync(path);
  for(const value of [one,ids[0],'Private family','7290000066318',config.key,config.token])assert(!bytes.includes(value));
  source.prepare('DELETE FROM saved_baskets WHERE id=?').run(ids[1]);
  source.prepare("UPDATE saved_baskets SET items_json='{}',version=8 WHERE id=?").run(ids[2]);
  source.prepare('DELETE FROM basket_accounts WHERE id=?').run(removed);
  source.prepare('INSERT INTO basket_accounts VALUES (?)').run(removed);
  const result=await restore(config,path,output,fetcher);
  assert.deepEqual(result,{restored:1,excluded:3});
  const db=new DatabaseSync(output,{readOnly:true});
  try{
    for(const table of ['basket_sessions','basket_login_flows'])assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
    const rows=db.prepare('SELECT * FROM saved_baskets').all();
    assert.equal(rows.length,1);
    assert.deepEqual({...rows[0]},{...source.prepare('SELECT * FROM saved_baskets WHERE id=?').get(ids[0])});
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  }finally{db.close();}
  const before=readFileSync(output);
  await assert.rejects(restore(config,path,output,fetcher));
  assert.deepEqual(readFileSync(output),before);
});

test('unverified inventory, truncated response, wrong key, tampering and wrong source cannot produce a restore',async t=>{
  const {config,fetcher,output}=fixture(t);
  const incomplete=async(...args)=>{
    const body=await (await fetcher(...args)).json();
    body.result[0].results.pop();
    return Response.json(body);
  };
  await assert.rejects(backup(config,incomplete,at));
  await assert.rejects(backup({...config,key:'short'},fetcher,at));
  assert.deepEqual(readdirSync(config.directory),[]);
  const {path}=await backup(config,fetcher,at);
  for(const invalid of [async()=>new Response(null,{status:403}),incomplete,async()=>Response.json({success:false})]){
    await assert.rejects(restore(config,path,output,invalid));
  }
  await assert.rejects(restore({...config,key:randomBytes(32).toString('hex')},path,output,fetcher));
  await assert.rejects(restore({...config,database:randomUUID()},path,output,fetcher));
  const data=readFileSync(path);
  data[data.length-3]^=1;
  writeFileSync(path,data);
  await assert.rejects(restore(config,path,output,fetcher));
  assert.deepEqual(readdirSync(config.directory).length,1);
});

test('backup and recovery require positive evidence of a current primary read',async t=>{
  const {config,fetcher,output}=fixture(t);
  const {path}=await backup(config,fetcher,at);
  for(const flag of [false,undefined,null,'true']){
    const unverified=async(...args)=>{
      const body=await (await fetcher(...args)).json();
      body.result[0].meta.served_by_primary=flag;
      return Response.json(body);
    };
    await assert.rejects(backup(config,unverified,at+1),/primary/);
    await assert.rejects(restore(config,path,output,unverified),/primary/);
  }
  assert.equal(readdirSync(config.directory).length,1);
});

test('rotation only prunes eligible authenticated archives',async t=>{
  const {config,fetcher}=fixture(t);
  const first=await backup(config,fetcher,at);
  const other=await backup({...config,key:randomBytes(32).toString('hex')},fetcher,at+1);
  const unrelated=join(config.directory,'unrelated.txt');
  writeFileSync(unrelated,'keep');
  await assert.rejects(backup(config,async()=>new Response(null,{status:503}),at+6*day));
  assert(readFileSync(first.path).length>0);
  const latest=await backup(config,fetcher,at+8*day);
  assert.throws(()=>readFileSync(first.path),{code:'ENOENT'});
  assert(readFileSync(other.path).length>0);
  assert.equal(readFileSync(unrelated,'utf8'),'keep');
  assert(readFileSync(latest.path).length>0);
});

test('an explicit empty inventory after the last deletion is safe, missing responses are not',async t=>{
  const {config,source,fetcher,output}=fixture(t);
  const {path}=await backup(config,fetcher,at);
  source.exec('DELETE FROM saved_baskets');
  assert.equal((await backup(config,fetcher,at+day)).count,0);
  assert.deepEqual(await restore(config,path,output,fetcher),{restored:0,excluded:4});
  await assert.rejects(backup(config,async()=>Response.json({success:true,result:[
    {meta:{rows_written:0,served_by_primary:true},success:true,results:[]}
  ]}),at+day));
});

test('offline maintenance verifies a prepared snapshot and expires it without a cloud token',async t=>{
  const {maintain}=await import('../scripts/basket-backup.mjs');
  const {config,fetcher}=fixture(t);
  const {path}=await backup(config,fetcher,at);
  const offline={...config,token:undefined};
  assert.deepEqual(maintain(offline,at+day),{verifiedCopies:1,skipped:0});
  assert.deepEqual(maintain({...offline,key:randomBytes(32).toString('hex')},at+7*day),{verifiedCopies:0,skipped:1});
  assert.ok(readFileSync(path).length);
  assert.deepEqual(maintain(offline,at+7*day),{verifiedCopies:0,skipped:0});
  assert.deepEqual(readdirSync(config.directory),[]);
});

test('outages preserve recent verified copies and expire old data at seven days',async t=>{
  const {config,fetcher}=fixture(t);
  const first=await backup(config,fetcher,at);
  const latest=await backup(config,fetcher,at+day);
  await assert.rejects(backup(config,async()=>new Response(null,{status:503}),at+7*day));
  assert.throws(()=>readFileSync(first.path),{code:'ENOENT'});
  assert(readFileSync(latest.path).length>0);
});
