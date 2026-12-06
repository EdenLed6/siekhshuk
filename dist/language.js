// Load before rendering so the storefront and its project pages share one language.
(() => {
  const url = new URL(window.location.href);
  const requested = url.searchParams.get('lang');
  const englishPath = /^\/en(?:\/|$)/.test(url.pathname);
  let saved;
  try { saved = localStorage.getItem('siekhshuk:language'); } catch {}
  const explicit = requested === 'en' || requested === 'he';
  const language = explicit ? requested : englishPath ? 'en' : saved === 'en' ? 'en' : 'he';
  if (explicit || englishPath) {
    try { localStorage.setItem('siekhshuk:language', language); } catch {}
  }
  if ((language === 'en') !== englishPath) {
    url.pathname = englishPath ? url.pathname.slice(3) || '/' : '/en' + url.pathname;
    window.location.replace(url.href);
  }
})();
