const resetKey='siekhshuk:shopping-reset:v1';
export const basketKey='sal-katan:basket:v1', productKey='sal-katan:products:v1',
  areaKey='sal-katan:area:v1', activeKey='siekhshuk:active-basket:v1';

// An older tab or a page restored from browser history must not put cleared data back.
export function shoppingStorage(storage=()=>localStorage){
  const generation=()=>{
    try{return storage().getItem(resetKey);}
    catch{return undefined;}
  };
  const initial=generation();
  const expired=()=>generation()!==initial;
  return {
    expired,
    write(key,value){
      if(!expired())storage().setItem(key,value);
    },
    clear(){
      const local=storage();
      for(const key of [basketKey,productKey,areaKey,activeKey])local.removeItem(key);
      local.setItem(resetKey,crypto.randomUUID());
    }
  };
}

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
