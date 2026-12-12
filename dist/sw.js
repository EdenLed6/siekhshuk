// Storefront navigations use the network. Prices, APIs and personal state are never cached here.
function offlineStorefront(language, pathname) {
  const english = language === 'en';
  const brand = english ? 'ChicShuk' : 'שיקשוק';
  const title = english ? 'You’re offline' : 'אין חיבור לאינטרנט';
  const copy = english
    ? 'Reconnect to view products and compare current prices.'
    : 'התחברו שוב כדי לראות מוצרים ולהשוות מחירים עדכניים.';
  const retry = english ? 'Try again' : 'ניסיון נוסף';
  const target = pathname + '?lang=' + language;
  return new Response(`<!doctype html>
<html lang="${language}" dir="${english ? 'ltr' : 'rtl'}">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#194d39"><title>${title} | ${brand}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100svh;display:grid;place-items:center;padding:1.5rem;background:#faf9f5;color:#192e25;font:1rem/1.6 system-ui,sans-serif}
  main{inline-size:min(100%,30rem)}
  .brand{color:#194d39;font-weight:750;margin:0 0 1.25rem}
  h1{font-size:clamp(1.8rem,6vw,2.6rem);line-height:1.15;margin:0}
  a{display:inline-block;padding:.6rem 1rem;border-radius:.7rem;background:#194d39;color:#fffefa;font-weight:650}
  a:focus-visible{outline:3px solid #194d39;outline-offset:4px}
</style>
<main data-pwa-offline-page><p class="brand">${brand}</p><h1>${title}</h1><p>${copy}</p><a href="${target}">${retry}</a></main>
</html>`, {
    status:503,
    headers:{
      'Content-Type':'text/html; charset=utf-8',
      'Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
    }
  });
}

// Updates use the browser's normal waiting phase to avoid interrupting open shopping sessions.
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !/^\/(?:en(?:\/|$))?(?:(?:basket|comparison|saved-baskets|nearby|account)\/?)?$/.test(url.pathname)) return;
  const explicit = url.searchParams.get('lang');
  const language = explicit === 'he' || explicit === 'en' ? explicit : /^\/en(?:\/|$)/.test(url.pathname) ? 'en' : 'he';
  event.respondWith(fetch(request, {cache:'no-store'}).catch(() => offlineStorefront(language,url.pathname)));
});
