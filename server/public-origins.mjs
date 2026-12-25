const legacyOrigin = 'https://siekhshuk.edenledom6.workers.dev';
const publicOrigin = 'https://chicshuk.net';

export function allowedBasketOrigin(configured, origin) {
  // Only the existing production binding opts in to the second Google callback.
  return (origin === configured && origin.startsWith('https://')) ||
    (configured === legacyOrigin && origin === publicOrigin);
}

export function publicRedirect(url) {
  if (url.hostname === 'www.chicshuk.net' ||
      (url.hostname === 'chicshuk.net' && url.protocol === 'http:')) {
    return Response.redirect(publicOrigin + url.pathname + url.search, 308);
  }
  return null;
}
