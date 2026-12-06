// GeoJSON positions are [longitude, latitude]. Retain the source's unrounded polygon.
function ringPosition(ring, {lat, lon}) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j], [x2, y2] = ring[i];
    const dx = x2 - x1, dy = y2 - y1;
    if (dx === 0 && dy === 0) continue;
    const cross = (lon - x1) * dy - (lat - y1) * dx;
    if (Math.abs(cross) <= 1e-11 * Math.hypot(dx, dy) &&
        lon >= Math.min(x1, x2) && lon <= Math.max(x1, x2) &&
        lat >= Math.min(y1, y2) && lat <= Math.max(y1, y2)) return 'boundary';
    if ((y1 > lat) !== (y2 > lat) && lon < dx * (lat - y1) / dy + x1) inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}

export function inDeliveryArea(area, point) {
  if (!area || !point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return false;
  const polygons = area.type === 'Polygon' ? [area.coordinates] : area.type === 'MultiPolygon' ? area.coordinates : [];
  return polygons.some(([outer, ...holes]) =>
    ringPosition(outer, point) === 'inside' && holes.every(hole => ringPosition(hole, point) === 'outside')
  );
}

export function readDeliveryPoint(params) {
  if (!params.has('lat') && !params.has('lon')) return null;
  if (!params.get('lat')?.trim() || !params.get('lon')?.trim()) throw new RangeError('Incomplete point');
  const lat = Number(params.get('lat')), lon = Number(params.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 29.35 || lat > 33.5 || lon < 34.15 || lon > 35.94)
    throw new RangeError('Invalid point');
  return {lat, lon};
}
