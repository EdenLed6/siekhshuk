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
      if(expired())return false;
      const local=storage();
      local.setItem(key,value);
      return !expired()&&local.getItem(key)===value;
    },
    clear(){
      const local=storage();
      for(const key of [basketKey,productKey,areaKey,activeKey])local.removeItem(key);
      const marker=crypto.randomUUID();
      local.setItem(resetKey,marker);
      if(local.getItem(resetKey)!==marker||[basketKey,productKey,areaKey,activeKey].some(key=>local.getItem(key)!==null)){
        throw Error('Shopping data cleanup not verified');
      }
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

// A different session, a cleared device or unavailable storage cannot inherit a draft.
export function tabDrafts(storage=()=>sessionStorage){
  const pending='chicshuk:pending-save:v1',key='chicshuk:draft:v1',intent='chicshuk:save-intent:v1';
  const forget=k=>{try{storage().removeItem(k);return !storage().getItem(k);}catch{return false;}};
  function read(k){
    try{return JSON.parse(storage().getItem(k));}catch{return null;}
  }
  function write(k,data){
    try{
      const value=JSON.stringify(data);
      storage().setItem(k,value);
      return storage().getItem(k)===value;
    }catch{return false;}
  }
  function get(scope){
    const data=read(key);
    if(!data)return null;
    if(!scope||scope!==data.scope){forget(key);return null;}
    return data.items;
  }
  return {
    get,
    preserve(scope,items){
      if(!scope)return false;
      const previous=get(scope);
      if(previous)return JSON.stringify(previous)===JSON.stringify(items);
      return write(key,{scope,items});
    },
    remove:()=>forget(key),
    clear(){return [key,intent,pending].map(forget).every(Boolean);},
    pending:scope=>!!scope&&read(pending)?.scope===scope,
    async begin(scope,payload){
      const previous=read(pending);
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
      const hash=Array.from(new Uint8Array(digest)).join('.');
      if(previous?.scope===scope&&previous?.hash===hash)return previous.requestId;
      const requestId=crypto.randomUUID();
      write(pending,{scope,hash,requestId});
      return requestId;
    },
    finish(id){if(read(pending)?.requestId===id)forget(pending);},
    login(name,items){return write(intent,{name,items});},
    resume(items){
      const data=read(intent);
      if(!forget(intent)||!data||JSON.stringify(data.items)!==JSON.stringify(items))return null;
      return data.name;
    }
  };
}
