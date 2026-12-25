// Distinct namespaces keep shared connections and authenticated edits independent.
export const accountLimits = [
  {type:'ratelimit',name:'LOGIN_LIMIT',namespace_id:'819201',simple:{limit:20,period:60}},
  {type:'ratelimit',name:'BASKET_WRITE_LIMIT',namespace_id:'819202',simple:{limit:120,period:60}},
  {type:'ratelimit',name:'SHOPPING_LIMIT',namespace_id:'819203',simple:{limit:180,period:60}}
];

const buckets = new Map();
const encoder = new TextEncoder();
const checks = new WeakMap();

export async function accountHealth(env,db,now) {
  const response=ok=>new Response(null,{status:ok?204:503,headers:{'Cache-Control':'no-store'}});
  if (accountLimits.slice(0,2).some(rule=>typeof env[rule.name]?.limit!=='function')) return response(false);
  const cached=checks.get(db);
  if (cached && now >= cached.time && now-cached.time < 60) return response(cached.ok);
  let ok=false;
  try {
    // Indexed bounded probe. Never read identities or return traffic counts.
    const row=await db.prepare('SELECT EXISTS(SELECT 1 FROM basket_login_flows WHERE expires_at > ? LIMIT 1 OFFSET 99) AS busy')
      .bind(now).first();
    ok=row?.busy===0;
  } catch {
    ok=false;
  }
  checks.set(db,{time:now,ok});
  return response(ok);
}

// A bounded per-isolate fallback keeps sign-in usable during a limiter outage.
function localLimit(key,limit,now) {
  const entry = buckets.get(key);
  if (entry && now < entry.until && now >= entry.until-60) {
    if (entry.count >= limit) return false;
    entry.count++;
  } else {
    if (buckets.size >= 2048) buckets.delete(buckets.keys().next().value);
    buckets.set(key,{until:now+60,count:1});
  }
  return true;
}

export async function allowAccountAction(env,request,owner,now) {
  const rule = accountLimits[owner ? 1 : 0];
  const identity = owner ? owner.id : request.headers.get('CF-Connecting-IP') || 'unknown';
  return allow(rule,env,identity,now);
}

const shoppingRoutes=new Set(['products','basket','online','geocode','area-services','photo','product-range']);
export async function shoppingDenied(env,request,path) {
  if(!path.startsWith('/api/')||!shoppingRoutes.has(path.slice(5)))return;
  const identity=request.headers.get('CF-Connecting-IP')||'unknown';
  if(await allow(accountLimits[2],env,identity,Math.floor(Date.now()/1000)))return;
  return Response.json({error:'rate_limited'},{status:429,headers:{'Retry-After':'60','Cache-Control':'no-store'}});
}

async function allow(rule,env,identity,now){
  // Never put an address, account id or cookie in telemetry or limiter keys.
  const bytes = encoder.encode([rule.name,Math.floor(now/86400),identity].join('/'));
  const key = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));
  const binding = env[rule.name];
  if (binding) {
    try {
      const result = await binding.limit({key});
      if (typeof result?.success === 'boolean') return result.success;
    } catch {
      // The local limit below still applies.
    }
  }
  return localLimit(key,rule.simple.limit,now);
}
