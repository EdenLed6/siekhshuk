// The browser navigates to Google for sign-in. No third-party scripts are embedded.
export const documentHeaders = {
  'Content-Security-Policy':[
    "default-src 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self'",
    "script-src-attr 'none'",
    "style-src 'self'",
    // Product colours and map markers use style attributes.
    "style-src-attr 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: https://tile.openstreetmap.org",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'"
  ].join('; '),
  'X-Frame-Options':'DENY',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'strict-origin-when-cross-origin',
  'Permissions-Policy':'geolocation=(self), camera=(), microphone=(), payment=()'
};

export function missingPage(path,method){
  const en=path==='/en'||path.startsWith('/en/');
  const home=en?'/en/':'/';
  const title=en?'Page not found':'העמוד לא נמצא';
  const body=`<!doctype html><html lang="${en?'en':'he'}" dir="${en?'ltr':'rtl'}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${title} | ChicShuk</title>
<link rel="stylesheet" href="/styles.css"></head><body><main class="missing-page">
<img src="/assets/brand.svg" width="84" height="84" alt="ChicShuk">
<h1>${title}</h1><p>${en?'The link may have changed. You can continue shopping.':'ייתכן שהקישור השתנה. אפשר להמשיך בקנייה.'}</p>
<a href="${home}#search">${en?'Search products':'חיפוש מוצרים'}</a>
<a href="${home}">${en?'Back to catalog':'חזרה לקטלוג'}</a></main></body></html>`;
  return new Response(method==='HEAD'?null:body,{status:404,headers:{...documentHeaders,
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
}

export function protectSite(handler){
  return {async fetch(request,env={}){
    const source=await handler.fetch(request,env);
    const response=new Response(source.body,source);
    // Keep streaming bodies and distinct authentication cookies intact.
    if(request.url.startsWith('https://'))response.headers.set('Strict-Transport-Security','max-age=86400');
    response.headers.set('X-Content-Type-Options','nosniff');
    return response;
  }};
}
