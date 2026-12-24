import {displayName,hebrewCity} from './english-data.mjs';
import {ui} from './locale.mjs';
import {localityName} from './compare.mjs';
// Locality lookup uses published municipality boundaries.
let localityIndex;
function withinRing(x,y,ring) {
  let inside=false;
  for (let i=0, j=ring.length-1;i<ring.length;j=i++) {
    const [xi,yi]=ring[i], [xj,yj]=ring[j];
    if ((yi>y)!==(yj>y) && x<(xj-xi)*(y-yi)/(yj-yi)+xi) inside=!inside;
  }
  return inside;
}
export function findLocality(entries,{lat,lon}) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const names=new Set();
  for (const [name,[w,s,e,n],polys] of entries) {
    if (lon<w || lon>e || lat<s || lat>n) continue;
    if (polys.some(([outer,...holes])=>withinRing(lon,lat,outer)&&!holes.some(r=>withinRing(lon,lat,r)))) names.add(name);
  }
  return names.size===1 ? [...names][0] : null;
}
export async function suggestLocality(point) {
  try {
    if (!localityIndex) localityIndex=getJson('/data/localities.json');
    const {entries}=await localityIndex;
    return findLocality(entries,point);
  } catch {localityIndex=undefined;return null;}
}

export function placeKey(value) {
  return String(value || '').normalize('NFKC').toLowerCase().replace(/[^א-תa-z0-9]/gu, '');
}

export function canonicalCity(value) {
  return hebrewCity(String(value ?? '').trim());
}

export function localityKey(value) {
  const key=placeKey(localityName(canonicalCity(value)));
  return key==='תלאביביפו' || key==='תלאביב' || key==='תא' ? 'תלאביב' : key.replace(/קריית/g,'קרית').replace(/^נהרייה$/,'נהריה');
}

export function validGeoPoint(lat,lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat>=29.35 && lat<=33.5 && lon>=34.15 && lon<=35.94;
}

export function geoFailureMessage(code) {
  const messages = {
    insecure:'זיהוי מיקום דורש חיבור HTTPS. אפשר לפתוח את האתר בדפדפן או לבחור נקודה ידנית.',
    policy:'החלון שבו האתר מוצג חוסם בקשות מיקום. פתחו את האתר בלשונית נפרדת, או בחרו נקודה במפה.',
    unsupported:'הדפדפן הזה אינו מספק מיקום. אפשר לבחור כתובת או נקודה במפה.',
    1:'הרשאת המיקום חסומה. אפשר לאפשר מיקום בהגדרות האתר והאפליקציה ולנסות שוב, או לבחור כתובת ידנית.',
    2:'המכשיר לא הצליח לאתר מיקום. ודאו ששירותי המיקום פעילים, נסו שוב או בחרו נקודה ידנית.',
    3:'זיהוי המיקום ארך יותר מדי זמן. נסו שוב, פתחו בדפדפן או בחרו נקודה ידנית.',
    outside:'הנקודה שהתקבלה מחוץ לאזור השירות בישראל. אפשר לבחור כתובת או נקודה ידנית.'
  };
  const english = {
    insecure:'Location access requires HTTPS. Open the site in a browser or select a point on the map.',
    policy:'This window blocks location access. Open the site in its own tab or choose a point on the map.',
    unsupported:'This browser cannot provide a location. Enter an address or choose a point on the map.',
    1:'Location access is blocked. Allow location in your browser or app settings and try again, or enter an address.',
    2:'Your device could not find its location. Check that location services are on, try again, or choose a point on the map.',
    3:'The location request timed out. Try again, open the site in your browser, or choose a point on the map.',
    outside:'The point is outside the service area in Israel. Enter an address or choose a point on the map.'
  };
  return ui(messages[code] || 'לא התקבלה גישה למיקום. אפשר לנסות שוב או להזין את האזור ידנית.',english[code] || 'Location is unavailable. Try again or enter your area manually.');
}

export function locateDevice({
  geo=globalThis.navigator?.geolocation,
  secure=globalThis.isSecureContext,
  policy=globalThis.document?.permissionsPolicy || globalThis.document?.featurePolicy,
  timeoutMs=18000
}={}) {
  const issue=code=>Object.assign(new Error(geoFailureMessage(code)),{code});
  return new Promise((resolve,reject)=>{
    if (secure===false) {reject(issue('insecure'));return;}
    if (policy?.allowsFeature?.('geolocation')===false) {reject(issue('policy'));return;}
    if (!geo?.getCurrentPosition) {reject(issue('unsupported'));return;}
    let settled=false;
    const deadline=setTimeout(()=>{settled=true;reject(issue(3));},timeoutMs);
    const finish=(callback,value)=>{
      if (settled) return;
      settled=true;clearTimeout(deadline);callback(value);
    };
    const success=result=>{
      const {latitude:lat,longitude:lon,accuracy}=result?.coords || {};
      if (!validGeoPoint(lat,lon)) {finish(reject,issue('outside'));return;}
      finish(resolve,{lat,lon,accuracy:Number.isFinite(accuracy)?accuracy:null});
    };
    const request=coarse=>{
      try {
        geo.getCurrentPosition(success,error=>{
          if (settled) return;
          if (!coarse && (error?.code===2 || error?.code===3)) {request(true);return;}
          finish(reject,issue(error?.code || 'unknown'));
        },{enableHighAccuracy:!coarse,maximumAge:coarse?300000:60000,timeout:coarse?5500:10500});
      } catch (error) {finish(reject,issue(error?.name==='SecurityError'?'policy':'unknown'));}
    };
    request(false);
  });
}

let nationalPlaces;
const cityIndexes=new Map();
async function getJson(url) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),6000);
  try {
    const response=await fetch(url,{signal:controller.signal});
    if (!response.ok) throw new Error(ui('אינדקס המקומות אינו זמין כרגע.','The location index is currently unavailable.'));
    return await response.json();
  } finally {clearTimeout(timer);}
}
async function placeManifest() {
  if (!nationalPlaces) nationalPlaces=getJson('/data/places/index.json').catch(error=>{nationalPlaces=null;throw error;});
  return nationalPlaces;
}
export async function cityNames() {
  try {
    const index=await placeManifest();
    return index.localityNames || Object.keys(index.cities);
  } catch {return [];}
}

export function houseKey(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s'׳״"]/gu,'').replace(/[־–]/gu,'-');
}
function nameWords(value) {
  return String(value).trim().split(/[\s־-]+/u).map(placeKey).filter(Boolean).sort().join(' ');
}
function streetMatches(name,needle,words) {
  const normalized=placeKey(name);
  if (!needle) return 0;
  if (normalized===needle) return 4;
  if (words.includes(' ')&&nameWords(name)===words) return 3;
  if (normalized.replace(/^ה/,'')===needle.replace(/^ה/,'')) return 2;
  return normalized.includes(needle)?1:0;
}

export function matchPlaces(index,{kind,city,query,number=''}) {
  const english=/[a-z]/i.test(query);
  const stripStreet=value=>value.trim().replace(/^(?:rehov|rechov|street|sderot|derech|derekh|road)\s+/i,'')
    .replace(/\s+(?:street|st\.?|road|rd\.?|avenue|ave\.?|boulevard|blvd\.?)$/i,'').trim();
  const stripHebrewStreet=value=>String(value).replace(/^(?:רחוב|רח['׳’]|שדרות|שד['׳’])\s+/u,'').trim();
  const term=english?stripStreet(query):query;
  const strippedTerm=english?term:stripHebrewStreet(term);
  const needle=placeKey(term);
  const words=nameWords(term);
  const rankName=name=>{
    const native=Math.max(streetMatches(name,needle,words),english?0:streetMatches(stripHebrewStreet(name),placeKey(strippedTerm),nameWords(strippedTerm)));
    if(native || !english)return native;
    const translated=displayName(name),base=stripStreet(translated);
    // A definite article is often omitted, as in Hashmonaim / HaHashmonaim.
    const withoutArticle=base.replace(/^Ha(?=[A-Z])/,'');
    return Math.max(streetMatches(translated,needle,words),streetMatches(base,needle,words),
      withoutArticle!==base&&placeKey(withoutArticle)===needle?2:0);
  };
  const house=houseKey(number);
  if (!needle || (kind==='address' && !house)) return [];
  const candidates=[];
  const add=(label,lat,lon,rank)=>{
    lat/=100000;lon/=100000;
    if(validGeoPoint(lat,lon)) candidates.push({label,city,lat,lon,rank,source:'OpenStreetMap'});
  };
  if (kind==='neighborhood') {
    for (const [name,lat,lon] of index.areas || []) {
      const rank=rankName(name);
      if(rank) add(name,lat,lon,rank);
    }
  } else {
    for (const [name,lat,lon,points] of index.roads || []) {
      const rank=rankName(name);
      if (!rank) continue;
      if (kind==='street') {add(name,lat,lon,rank);continue;}
      if(rank<2)continue;
      for (let i=0;i<points.length;i+=3) {
        if (houseKey(points[i])===house) add(name+' '+points[i],lat+points[i+1],lon+points[i+2],rank);
      }
    }
  }
  candidates.sort((a,b)=>b.rank-a.rank || a.label.localeCompare(b.label,'he'));
  if(kind!=='address')return candidates.slice(0,12);
  // Some indexed houses omit the road prefix. Prefer the explicit street and
  // accept only the same street words and house number on the second pass.
  if(!candidates.length&&/^דרך\s+/u.test(term)){
    const base=term.replace(/^דרך\s+/u,'');
    if(!/^דרך\s+/u.test(base))return matchPlaces(index,{kind,city,query:base,number}).filter(p=>p.rank>=3);
  }
  const seen=new Set();
  return candidates.filter(p=>{
    const key=JSON.stringify([nameWords(p.label),p.lat,p.lon]);
    if(seen.has(key))return false;
    seen.add(key);
    return true;
  }).slice(0,12);
}

// Parse only a complete, unambiguous address using the existing locality index.
// No network geocoder, inferred house number or fallback to a city center.
export function parseFullAddress(value,names){
  const raw=String(value??'').normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,'').trim();
  if(!raw||raw.length>180||!Array.isArray(names))return null;
  const tokens=[],commas=new Set();
  for(const part of raw.split(/[,،]+/u)){
    if(!part.trim())continue;
    if(tokens.length)commas.add(tokens.length);
    tokens.push(...part.trim().split(/\s+/u));
  }
  if(tokens.length<3)return null;
  const cities=new Map();
  for(const name of names){
    if(typeof name!=='string'||!name.trim())continue;
    const key=localityKey(name);
    if(key&&!cities.has(key))cities.set(key,canonicalCity(name));
  }
  const candidates=new Map(),delimited=new Map();
  const house=/^\d{1,5}(?:[א-תa-zA-Z]|[/-]\d{1,3})?$/u;
  function add(city,parts,explicit){
    if(parts.length<2)return;
    const variants=[];
    if(house.test(parts.at(-1)))variants.push([parts.slice(0,-1).join(' '),parts.at(-1)]);
    if(house.test(parts[0]))variants.push([parts.slice(1).join(' '),parts[0]]);
    for(const [street,number] of variants){
      if(street.length>100||!/[א-תa-z]/iu.test(street))continue;
      const key=JSON.stringify([localityKey(city),placeKey(street),houseKey(number)]);
      candidates.set(key,{city,street,number});
      if(explicit)delimited.set(key,{city,street,number});
    }
  }
  // Remove map-app suffixes without truncating a street such as Land of Israel.
  const postal=/^\d{7}$/;
  if(/^(?:israel|ישראל)$/iu.test(tokens.at(-1))){
    const followsCity=tokens.some((_,i)=>i>=2&&cities.has(localityKey(tokens.slice(i,-1).join(' '))));
    if(commas.has(tokens.length-1)||postal.test(tokens.at(-2))||house.test(tokens.at(-2))||followsCity)tokens.pop();
  }
  if(postal.test(tokens.at(-1)))tokens.pop();
  // The last split is needed when the city is a single word after the street.
  for(let i=1;i<tokens.length;i++){
    const prefix=cities.get(localityKey(tokens.slice(0,i).join(' ')));
    if(prefix)add(prefix,tokens.slice(i),commas.has(i));
    const suffix=cities.get(localityKey(tokens.slice(i).join(' ')));
    if(suffix)add(suffix,tokens.slice(0,i),commas.has(i));
  }
  // A comma distinguishes a street named after a city, such as Jaffa 100, Jerusalem.
  const matches=delimited.size?delimited:candidates;
  return matches.size===1?[...matches.values()][0]:null;
}

export async function searchPlaces({kind,city,query,number=''}) {
  const manifest=await placeManifest();
  const key=localityKey(city);
  const found=Object.entries(manifest.cities).find(([name])=>localityKey(name)===key);
  if (!found) return [];
  const [name,file]=found;
  if (!cityIndexes.has(file)) {
    if (cityIndexes.size>=4) cityIndexes.delete(cityIndexes.keys().next().value);
    cityIndexes.set(file,getJson('/data/places/'+file).catch(error=>{cityIndexes.delete(file);throw error;}));
  }
  return matchPlaces(await cityIndexes.get(file),{kind,city:name,query,number});
}

// The address registry needs its exact Hebrew street label. Never guess between near matches.
export async function canonicalStreet(query,city) {
  const matches=await searchPlaces({kind:'street',city,query}).catch(()=>[]);
  const best=matches.filter(match=>match.rank>=2 && match.rank===matches[0].rank);
  return best.length===1?best[0].label:query;
}

let settlementIndex;
const normalizedSettlements=new WeakMap();
export async function localityAnchor(city) {
  if(!city)return null;
  if(!settlementIndex)settlementIndex=getJson('/data/places/settlements.json').catch(error=>{settlementIndex=null;throw error;});
  return registeredAnchor(await settlementIndex,city);
}
export function registeredAnchor(index,city) {
  let names=normalizedSettlements.get(index);
  if(!names){
    names=new Map();
    for(const name of Object.keys(index.points)){
      const key=localityKey(name);
      names.set(key,names.has(key)?null:name);
    }
    normalizedSettlements.set(index,names);
  }
  const name=Object.hasOwn(index.points,city)?city:names.get(localityKey(city));
  if(!name)return null;
  const [lat,lon,rural]=index.points[name];
  return {city:name,lat,lon,rural:Boolean(rural),source:index.source,year:index.year};
}
export async function localityCenter(city) {
  const anchor=await localityAnchor(city).catch(()=>null);
  if(anchor)return anchor;
  if (!city) return null;
  // Reuse the CBS polygon response loaded for device localization.
  if (!localityIndex) localityIndex=getJson('/data/localities.json').catch(error=>{localityIndex=null;throw error;});
  const data=await localityIndex;
  const match=data.entries.find(([name])=>localityKey(name)===localityKey(city));
  if (!match) return null;
  const [w,s,e,n]=match[1];
  return {lat:(s+n)/2,lon:(w+e)/2};
}
