import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {savedBasketsAPI} from '../server/saved-baskets.mjs';

const origin = 'https://shop.example.test';
const path = '/api/saved-baskets';
const now = 1796893200;
const clientId = 'unit-test.apps.googleusercontent.com';
let nextClient=10;
const encoder = new TextEncoder();
const base64url = data => Buffer.from(data).toString('base64url');
const keyPair = await crypto.subtle.generateKey({
  name:'RSASSA-PKCS1-v1_5',hash:'SHA-256',modulusLength:2048,publicExponent:new Uint8Array([1,0,1])
},true,['sign','verify']);
const jwk = {...await crypto.subtle.exportKey('jwk',keyPair.publicKey),kid:'test-key',use:'sig'};

function makeDb(t, beforeMetadata) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys=ON;');
  sql.exec(readFileSync(new URL('../migrations/saved-baskets/0001.sql',import.meta.url),'utf8'));
  beforeMetadata?.(sql);
  sql.exec(readFileSync(new URL('../migrations/saved-baskets/0002.sql',import.meta.url),'utf8'));
  return {sql,prepare(query) {
    return {bind(...params) {
      return {
        first:async () => sql.prepare(query).get(...params) ?? null,
        all:async () => ({results:sql.prepare(query).all(...params)}),
        run:async () => sql.prepare(query).run(...params)
      };
    }};
  },async batch(statements) {
    sql.exec('BEGIN');
    try {for (const s of statements) await s.run();sql.exec('COMMIT');}
    catch (error) {sql.exec('ROLLBACK');throw error;}
  }};
}

async function token(claims) {
  const prefix = base64url(JSON.stringify({alg:'RS256',kid:jwk.kid})) + '.' +
    base64url(JSON.stringify({iss:'https://accounts.google.com',aud:clientId,iat:now,exp:now+60,...claims}));
  return prefix + '.' + base64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keyPair.privateKey,encoder.encode(prefix)));
}

function apiFor(db, requestOrigin = origin, configuredOrigin = requestOrigin) {
  const address='192.0.2.'+(nextClient++);
  const env = {SAVED_BASKETS_DB:db,GOOGLE_CLIENT_ID:clientId,GOOGLE_CLIENT_SECRET:'synthetic',SAVED_BASKETS_ORIGIN:configuredOrigin};
  return (suffix = '',{method = 'GET',body,cookie,siteOrigin = requestOrigin,fetcher,clock = now,binding = env} = {}) => {
    const headers = {Origin:siteOrigin,'CF-Connecting-IP':address};
    if (body !== undefined) headers['Content-Type']='application/json';
    if (cookie) headers.Cookie=cookie;
    return savedBasketsAPI(new Request(requestOrigin+path+suffix,{method,headers,body:body === undefined ? undefined : JSON.stringify(body)}),binding,fetcher,clock);
  };
}

async function login(api, sub, options = {}) {
  const body = {english:options.english ?? true};
  if (options.returnTo !== undefined) body.returnTo = options.returnTo;
  const start = await api('/auth/start',{method:'POST',body});
  assert.equal(start.status,200);
  const flowCookie = start.headers.getSetCookie()[0].split(';')[0];
  const redirect = new URL((await start.json()).url);
  const expectedCallback = (options.origin ?? origin)+path+'/auth/callback';
  assert.equal(redirect.searchParams.get('redirect_uri'),expectedCallback);
  assert.equal(redirect.origin,'https://accounts.google.com');
  assert.equal(redirect.searchParams.get('scope'),'openid');
  assert.equal(redirect.searchParams.get('code_challenge_method'),'S256');
  const state = redirect.searchParams.get('state');
  const key = redirect.searchParams.get('nonce');
  const callbackPath = '/auth/callback?state=' + state + '&code=synthetic-code';
  const fetcher = async (url, req) => {
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({keys:[jwk]});
    assert.equal(url,'https://oauth2.googleapis.com/token');
    assert.equal(req.redirect,'error');
    assert.equal(req.body.get('redirect_uri'),expectedCallback);
    const challenge = base64url(await crypto.subtle.digest('SHA-256',encoder.encode(req.body.get('code_verifier'))));
    assert.equal(challenge,redirect.searchParams.get('code_challenge'));
    return Response.json({id_token:await token({nonce:key,sub,...options.claims})});
  };
  const callback = await api(callbackPath,{cookie:options.wrongCookie ? flowCookie+'x' : flowCookie,fetcher});
  assert.equal(callback.status,303);
  const session = callback.headers.getSetCookie().find(value => value.startsWith('__Host-siekhshuk-session='));
  return {session:session?.split(';')[0],callback,flowCookie,callbackPath,fetcher};
}

test('login rate limits precede flow writes, isolate clients and never consume a valid callback',async t=>{
  const db=makeDb(t),keys=[];
  const binding={SAVED_BASKETS_DB:db,SAVED_BASKETS_ORIGIN:origin,GOOGLE_CLIENT_ID:clientId,
    GOOGLE_CLIENT_SECRET:'synthetic',LOGIN_LIMIT:{limit:async({key})=>{keys.push(key);return {success:false};}}};
  const start=(ip,from=origin,body='{}')=>savedBasketsAPI(new Request(origin+path+'/auth/start',{
    method:'POST',headers:{Origin:from,'Content-Type':'application/json','CF-Connecting-IP':ip},body
  }),binding,fetch,now);
  assert.equal((await start('192.0.2.1','https://other.test')).status,403);
  assert.equal((await start('192.0.2.1',origin,'{')).status,400);
  assert.deepEqual(keys,[]);
  for(const ip of ['192.0.2.1','192.0.2.1','192.0.2.2']){
    const res=await start(ip);
    assert.equal(res.status,429);
    assert.equal(res.headers.get('Retry-After'),'60');
    assert.equal(res.headers.get('Cache-Control'),'no-store');
    assert.equal(res.headers.get('Set-Cookie'),null);
  }
  assert.equal(keys[0],keys[1]);
  assert.notEqual(keys[0],keys[2]);
  assert(!keys.join('').includes('192.0.2.'));
  assert.equal(db.sql.prepare('SELECT count(*) AS n FROM basket_login_flows').get().n,0);
  let allowed=0;
  binding.LOGIN_LIMIT.limit=async()=>{allowed++;return {success:true};};
  const api=apiFor(db);
  const {session}=await login((p,o)=>api(p,{...o,binding}),'test');
  assert.ok(session);
  assert.equal(allowed,1);
});

test('account monitor reveals no identifiers or counts and detects unavailable or excessive pending sign-ins',async t=>{
  const db=makeDb(t),api=apiFor(db);
  const limiter={limit:async()=>({success:true})};
  const binding={SAVED_BASKETS_DB:db,SAVED_BASKETS_ORIGIN:origin,GOOGLE_CLIENT_ID:clientId,
    GOOGLE_CLIENT_SECRET:'synthetic',LOGIN_LIMIT:limiter,BASKET_WRITE_LIMIT:limiter};
  const health=clock=>api('/health',{binding,clock});
  assert.equal((await api('/health')).status,503);
  assert.equal((await health(now)).status,204);
  const insert=db.sql.prepare('INSERT INTO basket_login_flows VALUES (?,?,?, ?,?)');
  for(let n=0;n<100;n++)insert.run('key'+n,'nonce','verifier','en',now+600);
  const alarm=await health(now+61);
  assert.equal(alarm.status,503);
  assert.equal(alarm.headers.get('Cache-Control'),'no-store');
  assert.equal(await alarm.text(),'');
  assert.equal((await health(now+601)).status,204);
  assert.equal(db.sql.prepare('SELECT count(*) AS n FROM basket_login_flows').get().n,100);
  assert.equal((await api('/health',{binding:{...binding,SAVED_BASKETS_DB:{prepare(){throw Error('failed');},batch(){}}}})).status,503);
});

test('limiter outage still caps new login writes and resets after one minute',async t=>{
  const db=makeDb(t),api=apiFor(db);
  const binding={SAVED_BASKETS_DB:db,SAVED_BASKETS_ORIGIN:origin,GOOGLE_CLIENT_ID:clientId,
    GOOGLE_CLIENT_SECRET:'synthetic',LOGIN_LIMIT:{limit:async()=>{throw Error('Unavailable');}}};
  const start=clock=>api('/auth/start',{binding,method:'POST',body:{},clock});
  for(let i=0;i<20;i++)assert.equal((await start(now)).status,200);
  assert.equal((await start(now+59)).status,429);
  assert.equal(db.sql.prepare('SELECT count(*) AS n FROM basket_login_flows').get().n,20);
  assert.equal((await start(now+60)).status,200);
});

test('account writes are limited per owner without preventing reads, logout or deletion',async t=>{
  const db=makeDb(t),api=apiFor(db),seen=[];
  const binding={SAVED_BASKETS_DB:db,SAVED_BASKETS_ORIGIN:origin,GOOGLE_CLIENT_ID:clientId,
    GOOGLE_CLIENT_SECRET:'synthetic',BASKET_WRITE_LIMIT:{limit:async({key})=>{seen.push(key);return {success:false};}}};
  const a=await login(api,'a'),b=await login(api,'b'),other=await login(api,'a');
  const created=await (await api('',{cookie:a.session,method:'POST',body:{name:'One',items:{}}})).json();
  const id='/'+created.basket.id;
  for (const cookie of [a.session,other.session,b.session]){
    const res=await api(id,{binding,cookie,method:'PATCH',body:{version:1,name:'Two'}});
    assert.equal(res.status,429);
    assert.equal(res.headers.get('Retry-After'),'60');
  }
  assert.equal(seen[0],seen[1]);
  assert.notEqual(seen[0],seen[2]);
  assert.equal((await api('',{binding,cookie:a.session,method:'POST',body:{name:'Two',items:{}}})).status,429);
  assert.equal((await (await api('',{binding,cookie:a.session})).json()).baskets[0].name,'One');
  assert.equal((await api(id,{binding,cookie:a.session,method:'DELETE',body:{version:1}})).status,200);
  assert.equal((await api('/auth/logout',{binding,cookie:a.session,method:'POST'})).status,200);
  assert.equal((await api('/auth/account',{binding,cookie:other.session,method:'DELETE'})).status,200);
  assert.equal(seen.length,4);
});

test('saved accounts are unavailable until configured and requests cannot mutate across origins',async t => {
  const db=makeDb(t), api=apiFor(db);
  assert.deepEqual(await (await api('',{binding:{}})).json(),{enabled:false});
  assert.equal((await api('/auth/start',{method:'POST',body:{},siteOrigin:'https://unrelated.example'})).status,403);
  assert.equal((await api('',{method:'POST',body:{name:'Guest',items:{7290000066318:2}}})).status,401);
  const wrong = await login(api,'person',{wrongCookie:true});
  assert.equal(wrong.session,undefined);
  const bad = await login(api,'person',{claims:{aud:'other.apps.googleusercontent.com'}});
  assert.equal(bad.session,undefined);
  assert.equal(db.sql.prepare('SELECT count(*) AS total FROM basket_accounts').get().total,0);
});

test('production domains share saved baskets after independent Google logins but reject cross-origin writes',async t => {
  const db=makeDb(t), legacy='https://siekhshuk.edenledom6.workers.dev', custom='https://chicshuk.net';
  const oldSite=apiFor(db,legacy), newSite=apiFor(db,custom,legacy);
  const oldLogin=await login(oldSite,'alice',{origin:legacy});
  const body={name:'Weekly',items:{'7290000066318':3}};
  assert.equal((await oldSite('',{method:'POST',body,cookie:oldLogin.session})).status,201);
  const newLogin=await login(newSite,'alice',{origin:custom});
  assert.ok(newLogin.session);
  assert.notEqual(newLogin.session,oldLogin.session);
  for (const [site,cookie,siteOrigin] of [[oldSite,oldLogin.session,custom],[newSite,newLogin.session,legacy],[newSite,newLogin.session,'https://unrelated.example']]) {
    assert.equal((await site('',{method:'POST',body,cookie,siteOrigin})).status,403);
  }
  const listing=await (await newSite('',{cookie:newLogin.session})).json();
  assert.deepEqual(listing.baskets.map(b=>b.items),[body.items]);
});

test('production domain aliases exclude insecure requests, lookalikes, www and staging',async t => {
  const db=makeDb(t), legacy='https://siekhshuk.edenledom6.workers.dev';
  const rejected=['http://chicshuk.net','https://chicshuk.net:8443','https://chicshuk.net.example','https://www.chicshuk.net','https://staging.chicshuk.net'];
  for (const api of [...rejected.map(site=>apiFor(db,site,legacy)),apiFor(db,'https://chicshuk.net',origin)]) {
    assert.deepEqual(await (await api()).json(),{enabled:false});
    assert.equal((await api('/auth/start',{method:'POST',body:{}})).status,503);
  }
});

test('Google authorization codes issue a short-lived opaque browser session once and cannot be replayed',async t => {
  const db=makeDb(t), api=apiFor(db);
  const {session,callback,flowCookie,callbackPath,fetcher}=await login(api,'person');
  assert.ok(session);
  assert.match(callback.headers.get('location'),/^\/en\/\?saved-baskets=1#basket$/);
  assert.match(callback.headers.getSetCookie()[1],/Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=604800/);
  const replay = await api(callbackPath,{cookie:flowCookie,fetcher:()=>{assert.fail('replayed callback used the code');}});
  assert.equal(replay.headers.getSetCookie().length,1);
  const expired = await api('',{cookie:session,clock:now+7*86400});
  assert.equal((await expired.json()).signedIn,false);
});

test('Google login returns to the selected account or saved-basket page in either language',async t => {
  const api=apiFor(makeDb(t));
  for (const english of [false,true]) {
    for (const returnTo of ['account','saved-baskets']) {
      const {session,callback}=await login(api,'person',{english,returnTo});
      const expected=(english?'/en':'')+'/'+returnTo+'/?saved-baskets=1';
      assert.ok(session);
      assert.equal(callback.headers.get('location'),expected);
    }
  }
  const external=await login(api,'person',{returnTo:'https://unrelated.example/redirect'});
  assert.ok(external.session);
  assert.equal(external.callback.headers.get('location'),'/en/?saved-baskets=1#basket');

  const denied=await login(api,'person',{english:false,returnTo:'account',claims:{aud:'incorrect.apps.googleusercontent.com'}});
  assert.equal(denied.session,undefined);
  assert.equal(denied.callback.headers.get('location'),'/account/?saved-baskets=error');
});

test('exact quantities and identifiers survive another session, with account isolation and version checks',async t => {
  const db=makeDb(t),api=apiFor(db);
  const alice=(await login(api,'alice')).session;
  const bob=(await login(api,'bob')).session;
  const items={'7290000066318':3,'produce:banana':2};
  const saved = await api('',{method:'POST',body:{name:'שבועי',items},cookie:alice});
  assert.equal(saved.status,201);
  const {basket:record}=await saved.json();
  const aliceOtherDevice=(await login(api,'alice')).session;
  const listing=await (await api('',{cookie:aliceOtherDevice})).json();
  assert.deepEqual(listing.baskets.map(x=>x.items),[items]);
  assert.deepEqual((await (await api('',{cookie:bob})).json()).baskets,[]);
  for(const method of ['PATCH','DELETE']){
    assert.equal((await api('/'+record.id,{method,body:{name:'Other account',version:1},cookie:bob})).status,404);
  }
  assert.equal((await api('/'+record.id,{method:'PATCH',body:{name:'Renamed',version:1},cookie:aliceOtherDevice})).status,200);
  assert.equal((await api('/'+record.id,{method:'DELETE',body:{version:1},cookie:alice})).status,409);
  assert.equal((await api('/'+record.id,{method:'DELETE',body:{version:2},cookie:alice})).status,200);
  const wrongQuantity=await api('',{method:'POST',body:{name:'Invalid',items:{'7290000066318':0}},cookie:alice});
  assert.equal(wrongQuantity.status,400);
});

test('opt-in swaps persist independently and never merge two choices in one family',async t=>{
  const api=apiFor(makeDb(t));
  const cookie=(await login(api,'alice')).session;
  const sku='723098308338',other='7290001988114',key='swap:'+sku+':eggs-l-12';
  const create=items=>api('',{cookie,method:'POST',body:{name:'Weekly',items}});
  assert.equal((await create({[key]:1,[sku]:1})).status,400);
  assert.equal((await create({['swap:'+sku+':eggs-m-12']:2})).status,400);
  const items={[key]:2,[other]:1};
  const {basket}=await (await create(items)).json();
  const otherDevice=(await login(api,'alice')).session;
  const read=async()=>(await (await api('',{cookie:otherDevice})).json()).baskets[0].items;
  assert.deepEqual(await read(),items);
  const exact={[sku]:2,[other]:1};
  const response=await api('/'+basket.id,{cookie,method:'PATCH',body:{version:1,items:exact}});
  assert.equal(response.status,200);
  assert.deepEqual(await read(),exact);
});

test('milk opt-ins survive a fresh session, preserve protected cartons and can be revoked',async t=>{
  const api=apiFor(makeDb(t));
  const cookie=(await login(api,'alice')).session;
  const original='7290000042411',carton='7290004131074',key='swap:'+original+':milk-regular-3-1l';
  const items={[key]:2,[carton]:1};
  const response=await api('',{cookie,method:'POST',body:{name:'Milk',items}});
  assert.equal(response.status,201);
  const {basket}=await response.json();
  const device=(await login(api,'alice')).session;
  const read=async()=>(await (await api('',{cookie:device})).json()).baskets[0].items;
  assert.deepEqual(await read(),items);
  const patch=next=>api('/'+basket.id,{cookie,method:'PATCH',body:{version:basket.version,items:next}});
  assert.equal((await patch({['swap:'+carton+':milk-regular-3-1l']:1})).status,400);
  assert.deepEqual(await read(),items);
  const exact={[original]:2,[carton]:1};
  assert.equal((await patch(exact)).status,200);
  assert.deepEqual(await read(),exact);
});

test('creating an empty basket and modifying its items preserves optimistic concurrency',async t => {
  const api=apiFor(makeDb(t));
  const alice=(await login(api,'alice')).session;
  const bob=(await login(api,'bob')).session;
  const create=items=>api('',{method:'POST',body:{name:'Groceries',items},cookie:alice});
  const created=await create({});
  assert.equal(created.status,201);
  const {basket:initial}=await created.json();
  assert.deepEqual(initial.items,{});
  assert.equal(initial.version,1);
  const update=(body,cookie=alice)=>api('/'+initial.id,{method:'PATCH',body,cookie});
  const items={'7290000066318':3,'produce:banana':2};
  assert.equal((await update({items,version:1},bob)).status,404);
  const added=await update({items,version:1});
  assert.equal(added.status,200);
  assert.deepEqual((await added.json()).basket,{...initial,items,version:2});

  const reduced={'7290000066318':1};
  const [accepted,stale]=await Promise.all([
    update({name:'Refill',items:reduced,version:2}),
    update({items:{'produce:banana':3},version:1})
  ]);
  assert.equal(accepted.status,200);
  assert.equal(stale.status,409);
  assert.deepEqual((await accepted.json()).basket,{...initial,name:'Refill',items:reduced,version:3});

  const cleared=await update({items:{},version:3});
  assert.equal(cleared.status,200);
  assert.deepEqual((await cleared.json()).basket,{...initial,name:'Refill',items:{},version:4});
  const anotherSession=(await login(api,'alice')).session;
  const listing=await (await api('',{cookie:anotherSession})).json();
  assert.deepEqual(listing.baskets,[{...initial,name:'Refill',items:{},version:4}]);
});

test('item edits validate payloads without discarding the saved contents',async t => {
  const api=apiFor(makeDb(t)), cookie=(await login(api,'alice')).session;
  const items={'7290000066318':2};
  const create=items=>api('',{method:'POST',body:{name:'Original',items},cookie});
  const created=await create(items);
  assert.equal(created.status,201);
  const {basket:record}=await created.json();
  const patch=body=>api('/'+record.id,{method:'PATCH',body,cookie});

  for (const malformed of [null,[],3,'',{'7290000066318':0},{'7290000066318':1000},{'7290000066318':'2'},{'not-an-item':2}]) {
    assert.equal((await create(malformed)).status,400);
    assert.equal((await patch({name:'Invalid edit',items:malformed,version:1})).status,400);
  }
  assert.equal((await create(undefined)).status,400);
  assert.equal((await patch({version:1})).status,400);
  assert.equal((await patch({name:'   ',items:{},version:1})).status,400);
  const renamed=await patch({name:'Renamed',version:1});
  assert.equal(renamed.status,200);
  assert.deepEqual((await renamed.json()).basket,{...record,name:'Renamed',version:2});
});

test('metadata migration preserves legacy baskets, account isolation and versions',async t => {
  const owner=base64url(await crypto.subtle.digest('SHA-256',encoder.encode('google:alice')));
  const id=crypto.randomUUID(), items={'7290000066318':3};
  const db=makeDb(t,sql=>{
    sql.prepare('INSERT INTO basket_accounts (id) VALUES (?)').run(owner);
    sql.prepare('INSERT INTO saved_baskets (id,owner_id,name,items_json,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(id,owner,'Original',JSON.stringify(items),9,now-5,now-1);
  });
  const api=apiFor(db), cookie=(await login(api,'alice')).session;
  const list=await (await api('',{cookie})).json();
  assert.deepEqual(list.baskets,[{id,name:'Original',description:'',tag:'',items,version:9,createdAt:now-5,updatedAt:now-1}]);
  const bob=(await login(api,'bob')).session;
  const patch=(body,session=cookie)=>api('/'+id,{method:'PATCH',body,cookie:session});
  assert.equal((await patch({tag:'Other',version:9},bob)).status,404);
  const edited=await patch({description:'  משפחה\r\nשבת  ',tag:' שבועי ',version:9});
  assert.equal(edited.status,200);
  const expected={...list.baskets[0],description:'משפחה\nשבת',tag:'שבועי',version:10,updatedAt:now};
  assert.deepEqual((await edited.json()).basket,expected);
  assert.equal((await patch({items:{},version:9})).status,409);
  const saved=await patch({items:{},version:10});
  assert.deepEqual((await saved.json()).basket,{...expected,items:{},version:11});
  const cleared=await patch({tag:'',version:11});
  assert.deepEqual((await cleared.json()).basket,{...expected,items:{},tag:'',version:12});
});

test('metadata validates create and update without partial writes',async t => {
  const api=apiFor(makeDb(t)),cookie=(await login(api,'alice')).session;
  const create=details=>api('',{method:'POST',body:{name:'New',items:{},...details},cookie});
  const details={description:'א'.repeat(240),tag:'ב'.repeat(32)};
  const created=await create(details);
  assert.equal(created.status,201);
  const {basket:record}=await created.json();
  assert.equal(record.description,details.description);
  assert.equal(record.tag,details.tag);
  for (const invalid of [{description:details.description+'x'},{tag:details.tag+'x'},{tag:null},{description:1},
    {tag:'tag\nname'},{description:'bad\u0000content'},{tag:'bad\u202econtent'}]) {
    assert.equal((await create(invalid)).status,400);
    const response=await api('/'+record.id,{method:'PATCH',body:{name:'Changed',version:1,...invalid},cookie});
    assert.equal(response.status,400);
  }
  assert.deepEqual((await (await api('',{cookie})).json()).baskets,[record]);
});

test('sign-out revokes one session and account deletion revokes all account data',async t => {
  const db=makeDb(t),api=apiFor(db);
  const a=(await login(api,'alice')).session, second=(await login(api,'alice')).session, b=(await login(api,'bob')).session;
  assert.equal((await api('',{method:'POST',body:{name:'Weekly',items:{'7290000066318':1}},cookie:a})).status,201);
  assert.equal((await api('/auth/logout',{method:'POST',cookie:a})).status,200);
  assert.equal((await (await api('',{cookie:a})).json()).signedIn,false);
  assert.equal((await (await api('',{cookie:second})).json()).baskets.length,1);
  assert.equal((await api('/auth/account',{method:'DELETE',cookie:second})).status,200);
  assert.equal((await (await api('',{cookie:second})).json()).signedIn,false);
  assert.equal((await (await api('',{cookie:b})).json()).signedIn,true);
  assert.equal(db.sql.prepare('SELECT count(*) AS total FROM saved_baskets').get().total,0);
});

test('retrying a create is scoped to one owner and immutable content',async t=>{
  const api=apiFor(makeDb(t)),a=(await login(api,'alice')).session,b=(await login(api,'bob')).session;
  const body={name:'Home',items:{7290000066318:2},requestId:crypto.randomUUID()};
  const create=(cookie,extra={})=>api('',{cookie,method:'POST',body:{...body,...extra}});
  const first=(await (await create(a)).json()).basket;
  assert.deepEqual((await (await create(a)).json()).basket,first);
  assert.equal((await create(a,{items:{}})).status,409);
  assert.equal((await create(a,{requestId:'x'})).status,400);
  assert.notEqual((await (await create(b)).json()).basket.id,first.id);
  const list=async cookie=>(await api('',{cookie})).json();
  const state=await list(a);
  assert.equal(state.baskets.length,1);
  assert.ok(state.draftScope && state.draftScope!==(await list(b)).draftScope);
  assert.equal(state.draftScope,(await list(a)).draftScope);
});
