export function validItems(basket) {
  if (!basket || Array.isArray(basket) || typeof basket !== 'object') return [];
  return Object.entries(basket).filter(([id, count]) =>
    id && Number.isSafeInteger(count) && count > 0
  );
}

export function compareBasket(stores, basket) {
  const items = validItems(basket);
  if (!items.length) return [];
  return stores.map(store => {
    const missing = [];
    let totalAgorot = 0;
    for (const [id, quantity] of items) {
      const price = Object.hasOwn(store.prices || {}, id) ? store.prices[id] : null;
      if (!Number.isSafeInteger(price) || price <= 0) missing.push(id);
      else totalAgorot += price * quantity;
    }
    return {store, matched: items.length - missing.length, missing, totalAgorot, complete: !missing.length};
  }).sort((a, b) =>
    Number(b.complete) - Number(a.complete) ||
    b.matched - a.matched ||
    a.totalAgorot - b.totalAgorot ||
    String(a.store.name || '').localeCompare(String(b.store.name || ''), 'he')
  );
}

function validPoint(lat, lon) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    Number.isFinite(lon) && Math.abs(lon) <= 180;
}

export function distanceKm(origin, store) {
  if (!origin || !validPoint(origin.lat, origin.lon) || !validPoint(store.lat, store.lon)) return Infinity;
  const rad = angle => angle * Math.PI / 180;
  const dLat = rad(store.lat - origin.lat);
  const dLon = rad(store.lon - origin.lon);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(origin.lat)) * Math.cos(rad(store.lat)) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function localityName(value) {
  return String(value || '').trim().replace(/^(?:מושב|קיבוץ|היישוב|הישוב)\s+/u,'');
}

export function cityKey(value) {
  const normalized = localityName(value).replace(/[-־\s]/g, '').trim();
  if(normalized==='נהרייה')return 'נהריה';
  return normalized === 'תלאביביפו' ? 'תלאביב' : normalized.replace(/^קריית/,'קרית');
}

export function selectStores(stores, {city = '', position, radiusKm = 5} = {}) {
  if (position) return stores.filter(store => distanceKm(position, store) <= radiusKm);
  if (!city) return stores;
  return stores.filter(store => cityKey(store.city) === cityKey(city));
}
