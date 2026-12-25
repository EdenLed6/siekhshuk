import {allowedBasketOrigin} from './public-origins.mjs';

const googleAuthorization = 'https://accounts.google.com/o/oauth2/v2/auth';
const googleToken = 'https://oauth2.googleapis.com/token';
const googleKeys = 'https://www.googleapis.com/oauth2/v3/certs';
const callbackPath = '/api/saved-baskets/auth/callback';
const stateCookie = '__Host-siekhshuk-auth-state';
const sessionCookie = '__Host-siekhshuk-session';
const stateLifetime = 600;
const sessionLifetime = 7 * 86400;
const randomPattern = /^[A-Za-z0-9_-]{43}$/;
const loginPages = new Set(['saved-baskets','account']);
const encoder = new TextEncoder();

function encode(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}

function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid token component');
  return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), char => char.charCodeAt(0));
}

function random() {
  return encode(crypto.getRandomValues(new Uint8Array(32)));
}

async function digest(value) {
  return encode(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

function cookie(request, name) {
  const prefix = name + '=';
  const pair = request.headers.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix));
  return pair?.slice(prefix.length) ?? '';
}

function setCookie(name, value, seconds, sameSite = 'Lax') {
  return name + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=' + sameSite + '; Max-Age=' + seconds;
}

export function basketConfig(env, origin) {
  const {SAVED_BASKETS_ORIGIN: configuredOrigin, SAVED_BASKETS_DB: db, GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: secret} = env;
  if (typeof db?.prepare !== 'function' || typeof db.batch !== 'function' ||
      typeof clientId !== 'string' || !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId) ||
      typeof secret !== 'string' || !secret.trim() || !allowedBasketOrigin(configuredOrigin,origin)) return null;
  return {db, clientId, secret, origin};
}

export async function verifyGoogleToken(token, {clientId, nonce, now, fetcher = fetch}) {
  if (typeof token !== 'string' || token.length > 8192) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [head, body, signature] = parts;
  const parse = part => JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(part)));
  try {
    const header = parse(head);
    const claims = parse(body);
    if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 128 ||
        !['accounts.google.com','https://accounts.google.com'].includes(claims?.iss) ||
        claims.aud !== clientId || (claims.azp != null && claims.azp !== clientId) || claims.nonce !== nonce ||
        !Number.isSafeInteger(claims.exp) || claims.exp <= now || !Number.isSafeInteger(claims.iat) ||
        claims.iat > now + 60 || claims.iat < now - 600 || claims.exp <= claims.iat ||
        (claims.nbf != null && (!Number.isSafeInteger(claims.nbf) || claims.nbf > now)) ||
        typeof claims.sub !== 'string' || !/^[\x21-\x7e]{1,255}$/.test(claims.sub)) return null;
    const response = await fetcher(googleKeys, {redirect:'error', signal:AbortSignal.timeout(8000)});
    if (!response.ok) return null;
    const {keys} = await response.json();
    const jwk = keys?.find(key => key.kid === header.kid && key.kty === 'RSA' && (!key.use || key.use === 'sig'));
    if (!jwk) return null;
    const algorithm = {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
    const key = await crypto.subtle.importKey('jwk',jwk,algorithm,false,['verify']);
    return await crypto.subtle.verify(algorithm,key,decode(signature),encoder.encode(head + '.' + body)) ? claims.sub : null;
  } catch {
    return null;
  }
}

export async function startBasketLogin(config, english, now, returnTo) {
  const state = random(), nonce = random(), verifier = random();
  const {db, clientId, origin} = config;
  await db.batch([
    db.prepare('DELETE FROM basket_login_flows WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM basket_sessions WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO basket_login_flows (key, nonce, verifier, language, expires_at) VALUES (?, ?, ?, ?, ?)')
      .bind(await digest(state), nonce, verifier, english ? 'en' : 'he', now + stateLifetime)
  ]);
  const url = new URL(googleAuthorization);
  url.search = new URLSearchParams({
    client_id:clientId, redirect_uri:origin + callbackPath, response_type:'code', scope:'openid',
    state, nonce, code_challenge:await digest(verifier), code_challenge_method:'S256'
  });
  const browserState = loginPages.has(returnTo) ? state + '.' + returnTo : state;
  return {url:url.href, cookie:setCookie(stateCookie,browserState,stateLifetime)};
}

export async function basketOwner(request, {db}, now) {
  const token = cookie(request,sessionCookie);
  if (!randomPattern.test(token)) return null;
  const key = await digest(token);
  const row = await db.prepare('SELECT owner_id FROM basket_sessions WHERE key = ? AND expires_at > ?').bind(key,now).first();
  return row ? {id:row.owner_id,key} : null;
}

export function expireBasketSession() {
  return setCookie(sessionCookie,'',0,'Strict');
}

export async function completeBasketLogin(request, config, now, fetcher = fetch) {
  const url = new URL(request.url);
  const states = url.searchParams.getAll('state'), codes = url.searchParams.getAll('code');
  const cookies = [setCookie(stateCookie,'',0)];
  const [browserState, requestedPage] = cookie(request,stateCookie).split('.');
  let language = 'he', returnPage = '', signedIn = false;
  const {db, clientId, secret, origin} = config;
  const finish = () => {
    const headers = new Headers({
      'Location': (language === 'en' ? '/en/' : '/') + (returnPage ? returnPage + '/' : '') +
        '?saved-baskets=' + (signedIn ? '1' : 'error') + (returnPage ? '' : '#basket'),
      'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer'
    });
    for (const value of cookies) headers.append('Set-Cookie',value);
    return new Response(null,{status:303,headers});
  };
  if (states.length !== 1 || !randomPattern.test(states[0]) || states[0] !== browserState) return finish();
  const flow = await db.prepare('DELETE FROM basket_login_flows WHERE key = ? AND expires_at > ? RETURNING nonce, verifier, language')
    .bind(await digest(states[0]),now).first();
  if (!flow) return finish();
  language = flow.language;
  if (loginPages.has(requestedPage)) returnPage = requestedPage;
  if (codes.length !== 1 || !/^[\x21-\x7e]{1,2048}$/.test(codes[0]) || url.searchParams.has('error')) return finish();
  try {
    const exchange = await fetcher(googleToken, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
      body:new URLSearchParams({code:codes[0],client_id:clientId,client_secret:secret,redirect_uri:origin + callbackPath,
        grant_type:'authorization_code',code_verifier:flow.verifier})
    });
    if (!exchange.ok) return finish();
    const subject = await verifyGoogleToken((await exchange.json()).id_token,{clientId,nonce:flow.nonce,now,fetcher});
    if (!subject) return finish();
    const owner = await digest('google:' + subject);
    const session = random();
    const prior = cookie(request,sessionCookie);
    const statements = [
      db.prepare('INSERT INTO basket_accounts (id) VALUES (?) ON CONFLICT(id) DO NOTHING').bind(owner),
      db.prepare('INSERT INTO basket_sessions (key, owner_id, expires_at) VALUES (?, ?, ?)').bind(await digest(session),owner,now + sessionLifetime)
    ];
    if (randomPattern.test(prior)) statements.unshift(db.prepare('DELETE FROM basket_sessions WHERE key = ?').bind(await digest(prior)));
    await db.batch(statements);
    cookies.push(setCookie(sessionCookie,session,sessionLifetime,'Strict'));
    signedIn = true;
    return finish();
  } catch {
    return finish();
  }
}
