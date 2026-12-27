export {inDeliveryArea} from '../dist/delivery-area.mjs';

export function readDeliveryPoint(params) {
  if (!params.has('lat') && !params.has('lon')) return null;
  if (!params.get('lat')?.trim() || !params.get('lon')?.trim()) throw new RangeError('Incomplete point');
  const lat = Number(params.get('lat')), lon = Number(params.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 29.35 || lat > 33.5 || lon < 34.15 || lon > 35.94)
    throw new RangeError('Invalid point');
  return {lat, lon};
}
