// Local SQLite drill only. Production D1 recovery and a trustworthy record of
// deletions after the restore point must be verified separately.
import assert from 'node:assert/strict';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {savedBasketsAPI} from '../server/saved-baskets.mjs';

const now = 1796893200;
const origin = 'https://restore.example.test';

function session(db, owner) {
  const token = randomBytes(32).toString('base64url');
  const key = createHash('sha256').update(token).digest('base64url');
  db.prepare('INSERT INTO basket_sessions (key,owner_id,expires_at) VALUES (?,?,?)').run(key,owner,now+600);
  return '__Host-siekhshuk-session=' + token;
}

function request(db, cookie, id = '', version) {
  const binding = {
    batch() { assert.fail('No sign-in during restore'); },
    prepare(query) {
      return {bind(...params) {
        const stmt = db.prepare(query);
        return {
          first:async () => stmt.get(...params) ?? null,
          all:async () => ({results:stmt.all(...params)})
        };
      }};
    }
  };
  const headers = {Origin:origin,Cookie:cookie,'Content-Type':'application/json'};
  const req = new Request(origin+'/api/saved-baskets'+(id?'/'+id:''), {
    method:id?'PATCH':'GET',headers,body:id?JSON.stringify({name:'Updated',version}):undefined
  });
  return savedBasketsAPI(req,{
    SAVED_BASKETS_ORIGIN:origin,SAVED_BASKETS_DB:binding,
    GOOGLE_CLIENT_ID:'restore.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'synthetic'
  },()=>assert.fail('No external requests during restore'),now);
}

test('offline basket restore keeps owner and version, honors later deletions and invalidates old sessions',async t=>{
  const folder = mkdtempSync(join(tmpdir(),'basket-drill-'));
  const snapshot = join(folder,'snapshot.sqlite');
  const source = new DatabaseSync(':memory:');
  let restored;
  t.after(()=>{
    restored?.close();
    source.close();
    rmSync(folder,{recursive:true,force:true});
  });
  const migrations = new URL('../migrations/saved-baskets/',import.meta.url);
  source.exec('PRAGMA foreign_keys=ON');
  for(const name of readdirSync(migrations).filter(v=>v.endsWith('.sql')).sort()){
    source.exec(readFileSync(new URL(name,migrations),'utf8'));
  }
  source.exec("INSERT INTO basket_accounts(id) VALUES ('one'),('two'),('removed')");
  const insert = source.prepare('INSERT INTO saved_baskets (id,owner_id,name,description,tag,items_json,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)');
  const active = randomUUID(), deleted = randomUUID();
  insert.run(active,'one','Weekly','משפחה','Food','{"7290000066318":2}',7,now-100,now-10);
  insert.run(randomUUID(),'two','Empty','','','{}',1,now-20,now-20);
  insert.run(randomUUID(),'removed','Private','','','{}',1,now-20,now-20);
  insert.run(deleted,'one','Old','','','{}',1,now-20,now-20);
  const prior = session(source,'one');
  source.prepare("INSERT INTO basket_login_flows VALUES ('pending','nonce','verifier','he',?)").run(now+300);
  source.prepare('VACUUM INTO ?').run(snapshot);

  // Simulate authorized deletions recorded after the backup, before the outage.
  const applyDeletions = db=>{
    db.prepare('DELETE FROM saved_baskets WHERE id=?').run(deleted);
    db.prepare('DELETE FROM basket_accounts WHERE id=?').run('removed');
  };
  applyDeletions(source);
  const inventory = db=>db.prepare('SELECT * FROM saved_baskets ORDER BY id').all();
  const expected = inventory(source);
  assert.equal(expected.length,2);
  source.exec('DELETE FROM basket_accounts');
  assert.equal(inventory(source).length,0);

  restored = new DatabaseSync(snapshot);
  restored.exec('PRAGMA foreign_keys=ON');
  assert.equal(inventory(restored).length,4);
  assert.equal(restored.prepare('SELECT count(*) AS n FROM basket_sessions').get().n,1);
  assert.equal(restored.prepare('SELECT count(*) AS n FROM basket_login_flows').get().n,1);
  // Quarantine the copy until the independent deletion list is replayed and
  // all pre-restore authentication state is discarded, even if unexpired.
  restored.exec('BEGIN; DELETE FROM basket_sessions; DELETE FROM basket_login_flows;');
  applyDeletions(restored);
  restored.exec('COMMIT');
  assert.equal(restored.prepare('SELECT count(*) AS n FROM basket_sessions').get().n,0);
  assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.deepEqual(inventory(restored),expected);
  assert.equal(restored.prepare('SELECT count(*) AS n FROM basket_accounts').get().n,2);
  assert.equal(restored.prepare('SELECT count(*) AS n FROM basket_login_flows').get().n,0);
  assert.deepEqual(await (await request(restored,prior)).json(),{enabled:true,signedIn:false});
  const first = session(restored,'one'), second = session(restored,'two');
  const baskets = await (await request(restored,first)).json();
  assert.deepEqual(baskets.baskets.map(b=>b.id),[active]);
  assert.deepEqual(baskets.baskets[0].items,{'7290000066318':2});
  assert.equal((await request(restored,second,active,7)).status,404);
  assert.equal((await request(restored,first,active,6)).status,409);
  const updated = await request(restored,first,active,7);
  assert.equal(updated.status,200);
  assert.equal((await updated.json()).basket.version,8);
});
