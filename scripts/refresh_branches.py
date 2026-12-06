"""Rebuild the public feed directory. --register also fills unresolved exact house points."""
import argparse
import collections
import concurrent.futures
import datetime
import html
import json
import math
import pathlib
import re
import time
import urllib.parse
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA = ROOT / 'dist/data'
DIRECTORY = 'https://www.over.org.il/api/prices/table/prices_stores'
REGISTER = 'https://www.over.org.il/api/nadlan/address'
CARREFOUR = 'https://brand.carrefour.co.il/branches?iframemode=1'
VICTORY = 'https://www.victory.co.il/branches/'
OSM = 'https://www.openstreetmap.org/copyright'
IRON_ID='f7d9c47e-3414-4524-a187-a0f0e057b08a'
IRON='https://data.gov.il/api/3/action/datastore_search'
IRON_SOURCE='https://data.gov.il/he/datasets/moital/iron-branches/'+IRON_ID
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--raw', type=pathlib.Path, help='Optional copy of the full current store feed')
parser.add_argument('--cache', type=pathlib.Path, default=pathlib.Path('/tmp/sal-branch-register'))
parser.add_argument('--register', action='store_true')
parser.add_argument('--iron',type=pathlib.Path)
parser.add_argument('--output',type=pathlib.Path,default=DATA/'branches.json')
parser.add_argument('--public-register-only', action='store_true', help='Use statutory/public geographic sources only; skip direct retailer sites')
parser.add_argument('--carrefour', type=pathlib.Path)
parser.add_argument('--victory', type=pathlib.Path)
args = parser.parse_args()
args.cache.mkdir(parents=True, exist_ok=True)


def get(url, params=None):
    target = url + ('?' + urllib.parse.urlencode(params) if params else '')
    return urllib.request.urlopen(urllib.request.Request(target, headers={'User-Agent': 'SiekhShuk branch directory/1.0'}), timeout=14).read().decode('utf-8-sig')


def full_directory():
    all_rows = []
    while True:
        page = json.loads(get(DIRECTORY, {'current': 'true', 'limit': 1000, 'offset': len(all_rows), 'order': 'chain,store_id,sub_chain_id'}))
        all_rows.extend(page['rows'])
        if not page['has_more']:
            return all_rows
        if not page['rows']:
            raise RuntimeError('Incomplete current branch listing')


def normalize(s):
    return re.sub(r'[^א-תa-z0-9]', '', str(s or '').lower()).replace('קריית','קרית').replace('תקווה','תקוה')


def citykey(s):
    k = normalize(s)
    return {'תא':'תלאביב','תלאביביפו':'תלאביב','מודיעין':'מודיעיןמכביםרעות','פת':'פתחתקוה'}.get(k,k)


def streetkey(s):
    return normalize(re.sub(r'^(?:רחוב\s+|רח[׳’\x27]\s*|שד[׳’\x27]\s*)', lambda m: 'שדרות ' if m.group().startswith('שד') else '', s.strip()))


def alternate_streetkey(s):
    # Hebrew personal names sometimes appear surname-first in the address register.
    # Keep every token and accept only a single, unambiguous house point.
    words=re.findall(r'[א-תa-z0-9]+',re.sub(r'^[ ]*(?:רחוב|רח[׳\x27]?)\s+','',s,flags=re.I).lower())
    return tuple(sorted(map(normalize,words))) if len(words)>=2 else ()


def parse_addr(raw):
    text = html.unescape(str(raw or '')).strip(' ,.-')
    if not text:
        return None
    text = re.sub(r'^רח[\x27׳.]?\s+', '', text)
    # A range, intersection or unit cannot identify a single entrance.
    if re.search(r'\d\s*[-/–]\s*\d|(?:^|\s)(?:פינת|פנה|צומת)\s',text): return None
    marker = re.search(r'(?<!\S)(\d{1,4})([א-תa-zA-Z]?)(?=$|[,\s(])', text)
    if not marker: return None
    number = marker[1] + marker[2]
    street = text[:marker.start()].strip(' ,.\u200f-')
    if not street: street = text[marker.end():].split(',')[0].strip(' ,')
    if not street or not number.strip('0') or not re.search('[א-תA-Za-z]', street): return None
    return street,number


def valid(lat,lon):
    return isinstance(lat,(int,float)) and isinstance(lon,(int,float)) and 29.35 <= lat <= 33.5 and 34.15 <= lon <= 35.95


def only_point(points):
    if not points: return None
    lat,lon = points[0]
    if any(math.hypot((x-lat)*111,(y-lon)*94)>0.055 for x,y in points): return None
    return (round(lat,6),round(lon,6)) if valid(lat,lon) else None


def records(obj):
    if isinstance(obj,dict):
        yield obj
        for v in obj.values(): yield from records(v)
    elif isinstance(obj,list):
        for v in obj: yield from records(v)


def retailer_points():
    car = args.carrefour.read_text() if args.carrefour else get(CARREFOUR)
    body = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>',car,re.S)[1]
    carrows = {str(v['branch_code']):v for v in records(json.loads(body)) if isinstance(v.get('gps_point'),dict) and v['gps_point'].get('lat') and v['gps_point'].get('lng') and v.get('branch_code') and str(v.get('is_active'))=='1'}
    victory = args.victory.read_text() if args.victory else get(VICTORY)
    vrows = []
    for js in re.findall(r'<script[^>]*ld\+json[^>]*>(.*?)</script>',victory,re.S):
        try: v = json.loads(js)
        except ValueError: continue
        if v.get('address') and v.get('geo'): vrows.append(v)
    return carrows,vrows


def retailer_point(s, parsed):
    if s['chainId']=='carrefour:carrefour':
        other_id=re.search(r'\((\d{2,5})\)',s['name'])
        v = carrows.get(s['storeId']) or (carrows.get(other_id[1]) if other_id else None)
        if not v: return None
        addr = v.get('address','')
        other = parse_addr(addr)
        # Same published branch ID and address, or same city and specific branch name.
        equivalent = parsed and other and streetkey(parsed[0])==streetkey(other[0]) and parsed[1]==other[1]
        suffix = citykey(addr.rsplit(',',1)[-1])
        name = normalize(re.sub(r'קרפור|היפר|סיטי|מרקט|סניף','',v.get('title','')))
        gps=v['gps_point']; point=only_point([(float(gps['lat']),float(gps['lng']))])
        if not point:return None
        c=citykey(s['city']); actual=point_city(*point)
        city_agrees=c and (c==citykey(actual) or c==suffix)
        title=normalize(v.get('title',''))
        name=name.replace(c,'') if c else name
        distinct=len(name)>=3 and name in normalize(s['name'])
        street_agrees=bool(parsed and other and streetkey(parsed[0])==streetkey(other[0]))
        label_agrees=normalize(s['name'].replace('קרפור','').replace('סיטי','').replace('מרקט','').replace('היפר','')) in title
        if city_agrees and (equivalent or street_agrees or distinct or label_agrees or (len(c)>=3 and normalize(v['title'])==c and c in normalize(s['name']))):
            if addr and parse_addr(addr) and normalize(addr)!=normalize(s['address']):
                s['reportedAddress']=s['address'];s['address']=addr
            return (*point,CARREFOUR)
    if s['chainId']=='laib:victory' and parsed:
        matches=[]
        for v in vrows:
            address = v['address']; text = address.get('streetAddress',''); other = parse_addr(text)
            if not other or streetkey(other[0])!=streetkey(parsed[0]) or other[1]!=parsed[1]: continue
            zip_ok = s['zip'] not in ('','0000000') and s['zip']==address.get('postalCode')
            city_ok = len(citykey(s['city']))>=3 and citykey(s['city']) in citykey(v.get('name','')+' '+text)
            if city_ok or zip_ok:
                gps=v['geo']; matches.append((float(gps['latitude']),float(gps['longitude'])))
        point = only_point(matches)
        if point: return (*point,VICTORY)
    return None


REVIEWED_IRON={
    'laib:hcohen|1|1':('המלאכה','נתיבות','בעלי מלאכה',8,'היפר כהן המלאכה'),
    'laib:hcohen|1|45':('סניף מערב נתיבות','נתיבות','גני טל',2,'מערב נתיבות'),
    'laib:hcohen|1|65':('סניף מול שדרות','שדרות','שד בגין מנחם',1,'היפר כהן שדרות')
}

def iron_points():
    from pyproj import Transformer
    convert=Transformer.from_crs(2039,4326,always_xy=True)
    rows=json.loads(args.iron.read_text()) if args.iron else json.loads(get(IRON,{'resource_id':IRON_ID,'limit':1000}))
    payload=rows['result']
    if len(payload['records'])!=payload['total']: raise ValueError('Incomplete emergency branch register')
    index=collections.defaultdict(list); places={}
    for v in payload['records']:
        street,number=v.get('street') or '',str(v.get('N_HOME') or '')
        if not v.get('X') or not v.get('Y') or not street or not number.strip('0') or citykey(street)==citykey(v['city']): continue
        lon,lat=convert.transform(v['X'],v['Y'])
        if not valid(lat,lon):continue
        for sid,(_,city,road,house,branch) in REVIEWED_IRON.items():
            if (citykey(v['city']),streetkey(street),str(number),normalize(v['branch']))==(citykey(city),streetkey(road),str(house),normalize(branch)) and 'היפר כהן' in v['store']:
                places[sid]=(round(lat,6),round(lon,6),v['_id'])
        for key in {streetkey(street),alternate_streetkey(street)}-{()}:
            index[(citykey(v['city']),key,number)].append((lat,lon))
    return index,places


def government_point(s,parsed):
    # Government coordinates apply to a published establishment's exact civic address.
    # A co-located retailer at the same unique civic address has the same address point.
    if not parsed or not s['city']:return None
    street,number=parsed
    options=[]
    for key in {streetkey(street),alternate_streetkey(street)}-{()}:
        options.extend(ironrows.get((citykey(s['city']),key,number),[]))
    p=only_point(options)
    return (*p,IRON_SOURCE) if p else None


# Reviewed against the OSM supermarket node and the independently named facility
# at Migdal Junction. The Ministry's different Migdal street point is 1.5 km away.
MIGDAL_STORE={'id':'cerberus:salachd|1|4','name':'מגדל','city':'מגדל','address':'צומת מגדל',
    'lat':32.8282595,'lon':35.5127599,'source':'https://www.openstreetmap.org/node/4841363382',
    'review':'https://easy.co.il/page/26232625'}

def category(s):
    name=s['store_name'] or ''
    if 'pharm' in s['chain'] or (s['chain']=='shufersal:shufersal' and s['sub_chain_name']=='Be'): return 'pharmacy'
    if str(s['store_type'])=='2' or re.search(r'אונליין|און[ -]?ליין|משלוחים|ליקוט|פיק\s?אפ|online',name,re.I): return 'delivery'
    if str(s['store_type']) not in ('1','3') or re.search(r'מחסן|מרלו["״]?ג|test venue|חברה ראשית|חנויות כללי|משרדים|בית מרקחת',name,re.I): return 'nonRetail'
    return 'physical'


def register(s, parsed):
    import hashlib
    street,house=parsed; key=(s['city'],street,house)
    filename=args.cache/(hashlib.sha256(json.dumps(key,ensure_ascii=False).encode()).hexdigest()+'.json')
    if filename.exists():
        try:
            hit=json.loads(filename.read_text())
            ttl=30 if hit else 7
            if time.time()-filename.stat().st_mtime < ttl*86400:return hit
        except (ValueError,OSError): pass
    if not args.register: return None
    params={'city':key[0],'street':street,'number':house,'stat_area':'false','deals':'false'}
    try:
        doc=json.loads(get(REGISTER,params)); choices=[]
        for r in doc['data']:
            item=r.get('identity',{}); loc=item.get('settlement') or {}
            if citykey(loc.get('name'))!=citykey(key[0]) and (not s['cityCode'] or str(s['cityCode'])!=str(loc.get('code'))): continue
            for a in item.get('addresses',[]):
                if a.get('point_source')!='address_register' or streetkey(a['street'])!=streetkey(street): continue
                if str(a.get('house',''))+str(a.get('suffix') or '')!=house or not valid(a.get('lat'),a.get('lon')): continue
                choices.append((a['lat'],a['lon']))
        val=only_point(choices)
        result=[*val,REGISTER+'?'+urllib.parse.urlencode(params)] if val else None
        filename.write_text(json.dumps(result,ensure_ascii=False));return result
    except urllib.error.HTTPError as error:
        if error.code==404:filename.write_text('null')
        return None
    except (ValueError, OSError, KeyError, TypeError): return None


raw=json.loads(args.raw.read_text()) if args.raw else full_directory()
if len(raw)!=len({(s['chain'],s['sub_chain_id'],s['store_id']) for s in raw}): raise ValueError('Repeated branch identity')
exclusions={(r['chain'],r['storeId'],r['excludedCityCode']) for r in json.loads((DATA/'branch-exclusions.json').read_text())}
previous={(s['chainId'],s['subChainId'],s['storeId']):s for s in json.loads((DATA/'catalog.json').read_text())['stores'] if urllib.parse.urlsplit(s.get('coordinateSource','')).hostname=='gisn.tel-aviv.gov.il'}
manifest=json.loads((DATA/'places/index.json').read_text())['cities']
cities={citykey(c):c for c in manifest}
usable_city_names={**cities,'תא':cities.get('תלאביב','תל אביב-יפו')}
geometries=json.loads((DATA/'localities.json').read_text())['entries']
def within_ring(x,y,ring):
    inside=False
    for p,q in zip(ring,ring[1:]+ring[:1]):
        if (p[1]>y)!=(q[1]>y) and x<(q[0]-p[0])*(y-p[1])/(q[1]-p[1])+p[0]:inside=not inside
    return inside

def point_city(lat,lon):
    found=set()
    for city,(w,s,e,n),polys in geometries:
        if w<=lon<=e and s<=lat<=n and any(within_ring(lon,lat,outer) and not any(within_ring(lon,lat,hole) for hole in holes) for outer,*holes in polys):
            found.add(city)
    return found.pop() if len(found)==1 else None

carrows,vrows=({},[]) if args.public_register_only else retailer_points()
ironrows,ironstores=iron_points()
roads={}
def osm_point(city,parsed):
    if not parsed: return None
    source=cities.get(citykey(city))
    if not source: return None
    if source not in roads:
        index=collections.defaultdict(list)
        for road,lat,lon,houses in json.loads((DATA/'places'/manifest[source]).read_text())['roads']:
            for i in range(0,len(houses),3):
                for key in {streetkey(road),alternate_streetkey(road)}-{()}:
                    index[(key,str(houses[i]))].append(((lat+houses[i+1])/1e5,(lon+houses[i+2])/1e5))
        roads[source]=index
    street,house=parsed
    points=[]
    for key in {streetkey(street),alternate_streetkey(street)}-{()}: points.extend(roads[source].get((key,house),[]))
    val=only_point(points)
    return (*val,OSM) if val else None

spellings=collections.defaultdict(collections.Counter)
for entry in raw:
    city=entry.get('city')
    if entry.get('city_code') and city and citykey(city) in cities:
        spellings[str(entry['city_code'])][cities[citykey(city)]]+=1
canonical={code:counts.most_common(1)[0][0] for code,counts in spellings.items() if len(counts)==1}
all_stores=[]; pending=[]
for r in raw:
    chain,sub,number = r['chain'],str(r['sub_chain_id']),str(r['store_id'])
    sid='|'.join((chain,sub,number)); city=r['city'] or ''; city='' if city=='0' else city
    address=(r['address'] or '').strip(); address='' if address in ('0','ללא') else address
    status=category(r); name=(r['store_name'] or '').strip()
    if (chain,number,r['city_code']) in exclusions: status='conflictingLocality'
    # Some retailers publish the entire branch address in their name field.
    if status=='physical' and not city:
        if not address and ',' in name:
            tail=name.rsplit(',',1)[-1].strip()
            candidate=parse_addr(tail)
            if candidate:
                label=re.split(r'\d{1,4}[א-תa-zA-Z]?\s+',tail,maxsplit=1)
                matched=usable_city_names.get(citykey(label[-1])) if len(label)==2 else None
                if matched: city=matched;address=tail
        elif address: city=cities.get(citykey(name),'')
    if r.get('city_code') and str(r['city_code']) in canonical: city=canonical[str(r['city_code'])]
    source=previous.get((chain,sub,number))
    s={'id':sid,'chainId':chain,'subChainId':sub,'storeId':number,'chain':r.get('sub_chain_name') or r['chain_name'],'name':name,'city':city,'cityCode':r.get('city_code'),'address':address,'status':status,'zip':str(r.get('zip_code') or '')}
    if chain=='laib:mshuk' and number=='91':
        s['reportedName']=name; s['name']='ז׳בוטינסקי, רמת גן'; s['nameSource']='https://www.d.co.il/80021803/35760/'
    if not s['chain'] or s['chain'].isdigit(): s['chain']=r['chain_name']
    if status=='physical':
        parsed=parse_addr(address)
        point=None
        if all(s.get(k)==MIGDAL_STORE[k] for k in ('id','name','city','address')):
            point=(MIGDAL_STORE['lat'],MIGDAL_STORE['lon'],MIGDAL_STORE['source']);s['locationReview']=MIGDAL_STORE['review']
        if sid in ironstores and name==REVIEWED_IRON[sid][0]:
            _,city,road,house,_=REVIEWED_IRON[sid]; lat,lon,record_id=ironstores[sid]
            s['reportedCity']=s['city'];s['reportedAddress']=s['address'];s['city']=city;s['address']=road+' '+str(house)
            point=(lat,lon,IRON+'?'+urllib.parse.urlencode({'resource_id':IRON_ID,'filters':json.dumps({'_id':record_id})}))
        if source and normalize(source['address'])==normalize(address) and citykey(city)==citykey(source['city']):
            point=(source['lat'],source['lon'],source['coordinateSource'])
        if not point: point=retailer_point(s,parsed)
        if not point: point=government_point(s,parsed)
        if not point: point=osm_point(city,parsed)
        if point and point[2] in (VICTORY,CARREFOUR):
            geo_city=point_city(point[0],point[1])
            if geo_city and citykey(geo_city)!=citykey(s['city']):
                if citykey(s['city']) in cities:point=None
                else:s['reportedCity']=s['city'];s['city']=geo_city
        if point: s['lat'],s['lon'],s['coordinateSource']=point
        elif parsed and city: pending.append((s,parsed))
    del s['zip'];all_stores.append(s)

def save():
    counts=collections.Counter(s['status'] for s in all_stores)
    mapped=[s for s in all_stores if 'lat' in s]
    chains=collections.Counter(s['chainId'] for s in all_stores); active=[s for s in all_stores if s['status']=='physical']
    by_chain={c:{'reported':n,'physical':sum(s['chainId']==c for s in active),'mapped':sum(s['chainId']==c for s in mapped)} for c,n in sorted(chains.items())}
    coverage={'reported':len(all_stores),'feeds':len(chains),**counts,'mapped':len(mapped),'unmapped':len(active)-len(mapped),'mappedCities':len({citykey(s['city']) for s in mapped if s['city']}),'physicalFeeds':len({s['chainId'] for s in active}),'mappedFeeds':len({s['chainId'] for s in mapped}),'byChain':by_chain}
    payload={'asOf':str(datetime.datetime.now(datetime.timezone.utc).date()),'sourceUrl':DIRECTORY,'coverage':coverage,'stores':all_stores}
    name=args.output; tmp=name.with_suffix('.tmp'); tmp.write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':'))+'\n'); tmp.replace(name)
    print({k:v for k,v in coverage.items() if k!='byChain'},flush=True)
print('Eligible exact address register lookups:',len(pending),flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
    tasks={pool.submit(register,s,p):s for s,p in pending}
    for i,f in enumerate(concurrent.futures.as_completed(tasks),1):
        point=f.result();s=tasks[f]
        if point: s['lat'],s['lon'],s['coordinateSource']=point
        if args.register and i%100==0: print('Register lookups completed:',i,'of',len(tasks),flush=True)
save()
