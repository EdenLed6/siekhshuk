// Persist precise location only with explicit device-local opt-in.
export function areaForStorage(area){
  if(!area||typeof area!=='object')return {};
  if(area.rememberPrecise===true&&area.position)return {...area};
  const copy={...area};
  const hadPrecise=Boolean(copy.position||copy.locationType&&copy.locationType!=='city');
  for(const key of ['position','useRadius','locationType','locationLabel','locationAccuracy','placeQuery','houseNumber','rememberPrecise'])delete copy[key];
  if(hadPrecise){delete copy.settlementAnchor;delete copy.physicalPreference;delete copy.physicalScope;delete copy.radiusKm;}
  return copy;
}
