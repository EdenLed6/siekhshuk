import {BodyTooLarge, readBoundedJSON} from './request-json.mjs';
import {basketConfig, basketOwner, completeBasketLogin, expireBasketSession, startBasketLogin} from './basket-auth.mjs';
import {conflictingSwaps,validBasketItem} from './basket-items.mjs';
import {accountHealth,allowAccountAction} from './account-limits.mjs';

const root = '/api/saved-baskets';
const savedId = /^\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/;
const namePattern = /^[^\p{Cc}\p{Cf}]{1,80}$/u;
const fields = 'id, name, description, tag, items_json, version, created_at, updated_at';

function json(data, status = 200, headers = {}) {
  return Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff',...headers}});
}

function basket(row) {
  return {id:row.id,name:row.name,description:row.description,tag:row.tag,items:JSON.parse(row.items_json),version:row.version,
    createdAt:row.created_at,updatedAt:row.updated_at};
}

// Domain-separated identifiers. No account or credential material reaches the client.
async function opaqueId(domain,key,nonce='') {
  const data=new TextEncoder().encode(JSON.stringify([domain,key,nonce]));
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',data)).slice(0,16);
  bytes[6]=(bytes[6]&15)|64;
  bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

function slowDown() {
  return json({error:'rate_limited'},429,{'Retry-After':'60'});
}

function nameFrom(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  return namePattern.test(name) ? name : null;
}

function metadataFrom(body) {
  // NULL preserves omitted fields on PATCH. An empty string explicitly clears them.
  const details = {description:null,tag:null};
  for (const key of Object.keys(details)) {
    if (!Object.hasOwn(body,key)) continue;
    if (typeof body[key] !== 'string') return {error:key};
    const value = body[key].trim().replace(/\r\n?/g,'\n');
    const description = key === 'description';
    if ([...value].length > (description ? 240 : 32) ||
        /[\p{Cc}\p{Cf}\p{Cs}]/u.test(description ? value.replaceAll('\n','') : value)) return {error:key};
    details[key] = value;
  }
  return details;
}

function validBasketItems(items) {
  if (!items || typeof items !== 'object' || Array.isArray(items)) return false;
  const entries = Object.entries(items);
  return entries.length <= 80 && !conflictingSwaps(items) && entries.every(([id, quantity]) => validBasketItem(id,quantity));
}

async function jsonBody(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new SyntaxError('Expected JSON');
  }
  try {return await readBoundedJSON(request,8192);}
  catch (error) {
    if (error instanceof BodyTooLarge) throw error;
    throw new SyntaxError('Invalid JSON');
  }
}

export async function savedBasketsAPI(request, env = {}, fetcher = fetch, now = Math.floor(Date.now()/1000)) {
  const url = new URL(request.url);
  if (url.pathname !== root && !url.pathname.startsWith(root + '/')) return null;
  const path = url.pathname.slice(root.length);
  const config = basketConfig(env,url.origin);
  const method = request.method;
  if (!config) return path === '' && method === 'GET' ? json({enabled:false}) : json({error:'unavailable'},503);
  const isRead = method === 'GET';
  if (!isRead && request.headers.get('Origin') !== config.origin) return json({error:'origin'},403);
  const {db} = config;
  if (path === '/health' && isRead) return accountHealth(env,db,now);
  try {
    if (path === '/auth/start' && method === 'POST') {
      const body = await jsonBody(request);
      if (!await allowAccountAction(env,request,null,now)) return slowDown();
      const choice = await startBasketLogin(config,body?.english === true,now,body?.returnTo);
      return json({url:choice.url},200,{'Set-Cookie':choice.cookie});
    }
    if (path === '/auth/callback' && isRead) return await completeBasketLogin(request,config,now,fetcher);
    const owner = await basketOwner(request,config,now);
    if (path === '' && isRead) {
      if (!owner) return json({enabled:true,signedIn:false});
      const {results} = await db.prepare('SELECT ' + fields + ' FROM saved_baskets WHERE owner_id = ? ORDER BY updated_at DESC, id')
        .bind(owner.id).all();
      return json({enabled:true,signedIn:true,draftScope:await opaqueId('tab-draft',owner.key),baskets:results.map(basket)});
    }
    if (!owner) return json({error:'sign_in'},401);
    if (path === '/auth/logout' && method === 'POST') {
      await db.prepare('DELETE FROM basket_sessions WHERE key = ?').bind(owner.key).run();
      return json({signedIn:false},200,{'Set-Cookie':expireBasketSession()});
    }
    if (path === '/auth/account' && method === 'DELETE') {
      await db.prepare('DELETE FROM basket_accounts WHERE id = ?').bind(owner.id).run();
      return json({signedIn:false},200,{'Set-Cookie':expireBasketSession()});
    }
    if (path === '' && method === 'POST') {
      if (!await allowAccountAction(env,request,owner,now)) return slowDown();
      const body = await jsonBody(request);
      const name = nameFrom(body);
      const items = body?.items;
      if (!name || !validBasketItems(items)) return json({error:'basket'},400);
      const details = metadataFrom(body);
      if (details.error) return json(details,400);
      if (body.requestId!==undefined && (typeof body.requestId!=='string'||!savedId.test('/'+body.requestId))) return json({error:'request_id'},400);
      if (body.draftScope!==undefined && body.draftScope!==await opaqueId('tab-draft',owner.key)) return json({error:'session_changed'},401);
      const id=body.requestId?await opaqueId('create',owner.id,body.requestId):crypto.randomUUID();
      const row = await db.prepare('INSERT INTO saved_baskets (id, owner_id, name, description, tag, items_json, created_at, updated_at) ' +
        'SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM saved_baskets WHERE owner_id = ?) < 100 ON CONFLICT(id) DO NOTHING RETURNING ' + fields)
        .bind(id,owner.id,name,details.description ?? '',details.tag ?? '',JSON.stringify(items),now,now,owner.id).first();
      if (row) return json({basket:basket(row)},201);
      if (body.requestId) {
        const prior=await db.prepare('SELECT '+fields+' FROM saved_baskets WHERE id = ? AND owner_id = ?').bind(id,owner.id).first();
        if (prior) {
          if (prior.version!==1 || prior.name!==name || prior.description!==(details.description??'') ||
              prior.tag!==(details.tag??'') || prior.items_json!==JSON.stringify(items)) return json({error:'conflict'},409);
          return json({basket:basket(prior)});
        }
      }
      return json({error:'limit'},409);
    }
    const match = path.match(savedId);
    if (!match || (method !== 'PATCH' && method !== 'DELETE')) return json({error:'not_found'},404);
    const [,id] = match;
    const body = await jsonBody(request);
    if (!Number.isSafeInteger(body?.version) || body.version < 1) return json({error:'version'},400);
    let name = null, itemsJson = null, details;
    if (method === 'PATCH') {
      if (!await allowAccountAction(env,request,owner,now)) return slowDown();
      const hasName = Object.hasOwn(body,'name');
      const hasItems = Object.hasOwn(body,'items');
      details = metadataFrom(body);
      if (details.error) return json(details,400);
      if (!hasName && !hasItems && details.description === null && details.tag === null) return json({error:'name'},400);
      if (hasName) {
        name = nameFrom(body);
        if (!name) return json({error:'name'},400);
      }
      if (hasItems) {
        if (!validBasketItems(body.items)) return json({error:'basket'},400);
        itemsJson = JSON.stringify(body.items);
      }
    }
    const row = method === 'PATCH'
      ? await db.prepare('UPDATE saved_baskets SET name = COALESCE(?, name), description = COALESCE(?, description), ' +
        'tag = COALESCE(?, tag), items_json = COALESCE(?, items_json), ' +
        'updated_at = ?, version = version + 1 WHERE id = ? AND owner_id = ? AND version = ? RETURNING ' + fields)
        .bind(name,details.description,details.tag,itemsJson,now,id,owner.id,body.version).first()
      : await db.prepare('DELETE FROM saved_baskets WHERE id = ? AND owner_id = ? AND version = ? RETURNING id')
        .bind(id,owner.id,body.version).first();
    if (row) return method === 'PATCH' ? json({basket:basket(row)}) : json({deleted:true});
    const owned = await db.prepare('SELECT id FROM saved_baskets WHERE id = ? AND owner_id = ?').bind(id,owner.id).first();
    return owned ? json({error:'conflict'},409) : json({error:'not_found'},404);
  } catch (error) {
    if (error instanceof BodyTooLarge) return json({error:'body_too_large'},413);
    if (error instanceof SyntaxError) return json({error:'invalid_json'},400);
    return json({error:'unavailable'},503);
  }
}
