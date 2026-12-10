"""Build an explicit chain-and-item crosswalk for fresh produce sold per kilogram."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from decimal import Decimal, InvalidOperation
import gzip
import hashlib
import json
from pathlib import Path
import re
import tempfile
import time
from threading import Lock
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from xml.etree import ElementTree

ROOT=Path(__file__).resolve().parents[1]
BASE='https://www.over.org.il/api/prices/table/'
RUN_DATE=datetime.now(ZoneInfo('Asia/Jerusalem')).date()
WINDOW_DAYS=30
FIRST_DATE=RUN_DATE-timedelta(days=WINDOW_DAYS-1)
# Full-name matches keep loose fruit distinct from netted, organic and named varieties.
TERMS={
 'orange':('תפוזים בתפזורת','תפוז','תפוז|תפוזים'),
 'orange-net':('תפוזים ברשת','תפוז','תפוז(?:ים)? (?:ארוז )?ברשת|תפוז(?:ים)? רשת'),
 'orange-juice':('תפוזים לסחיטה','תפוז','תפוז(?:ים)? (?:למיץ|לסחיטה)'),
 'orange-juice-net':('תפוזים לסחיטה ברשת','תפוז','תפוז(?:ים)? (?:למיץ|לסחיטה) ברשת'),
 'orange-organic':('תפוזים אורגניים בתפזורת','תפוז','תפוז אורגני|תפוזים אורגניים'),
 'orange-blood':('תפוזי דם','תפוז','תפוז דם|תפוזי דם|תפוז אדום|תפוז אדום דם'),
 'orange-navel':('תפוז טבורי','תפוז','תפוז [טת]בורי|תפוזים [טת]בוריים'),
 'kumquat':('תפוז סיני','תפוז','תפוז סיני|תפוזים סיניים'),
 'lemon':('לימונים בתפזורת','לימון','לימון|לימונים'),
 'banana':('בננות בתפזורת','בננ','בננה|בננות'),
 'avocado':('אבוקדו בתפזורת','אבוקדו','אבוקדו'),
 'apple':('תפוחי עץ בתפזורת','תפוח','תפוח|תפוחים|תפוח עץ|תפוחי עץ'),
 'apple-granny':('תפוח גרני סמית בתפזורת','תפוח','תפוח(?:י עץ| עץ|ים)? (?:גרני סמית|גרני סמיט|גרנד סמית|גרנד סמיט)'),
 'apple-pink':('תפוח פינק ליידי בתפזורת','תפוח','תפוח(?:י עץ| עץ|ים)? פינק ליי?די'),
 'tomato':('עגבניות בתפזורת','עגבני','עגבניה|עגבנייה|עגבניות'),
 'cucumber':('מלפפונים בתפזורת','מלפפון','מלפפון|מלפפונים'),
 'carrot':('גזר בתפזורת','גזר','גזר'),
 'potato':('תפוחי אדמה בתפזורת','תפוח','תפוחי אדמה|תפוח אדמה|תפוא'),
 'onion':('בצל בתפזורת','בצל','בצל|בצל יבש'),
 'onion-red':('בצל סגול בתפזורת','בצל','בצל סגול|בצל אדום'),
 'pear':('אגסים בתפזורת','אגס','אגס|אגסים'),
}
def normalize(value):
    text=re.sub(r'["״׳\'().,\-]',' ',str(value or ''))
    text=re.sub(r'\s+',' ',text).strip()
    return re.sub(r'(?: (?:ישראל|תוצרת ישראל|בתפזורת|תפזורת|במשקל|שקיל|טרי|טריים|טריות|ק ג|קילוגרם|לק ג))+$','',text).strip()
RULES=[('produce:'+key,re.compile('(?:'+pattern+')')) for key,(_,__,pattern) in TERMS.items()]
def match(name):
    text=normalize(name)
    return next((key for key,rule in RULES if rule.fullmatch(text)),None)
def kilogram(unit,quantity):
    unit=normalize_unit(unit)
    try: qty=Decimal(str(quantity or 0))
    except InvalidOperation:return False
    return (unit in {'קג','קילוגרם','קילוגרמים','קילו','kg'} and qty in {0,1}) or (unit in {'גרם','גרמים','גר','g'} and qty==1000)
def normalize_unit(unit):
    return re.sub(r'[^א-תa-z]','',str(unit or '').lower())
def agorot(price):
    try:
        value=Decimal(str(price))*100
        if value>0 and value<=100000 and value==value.to_integral_value():return int(value)
    except (InvalidOperation,ValueError):pass
    return None
def atomic(path,data):
    with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False) as f:
        json.dump(data,f,ensure_ascii=False,separators=(',',':'),sort_keys=True);f.write('\n')
    Path(f.name).replace(path)
# The public source allows 60 requests/minute per IP. Leave room for other service users.
request_lock=Lock()
next_request=0.0
def pace(seconds=2.1):
    global next_request
    with request_lock:
        wait=next_request-time.monotonic()
        if wait>0:time.sleep(wait)
        next_request=time.monotonic()+seconds
def pages(table,params,cache,allow_network=True):
    rows=[]
    while True:
        q={**params,'limit':'1000','offset':str(len(rows))}
        url=BASE+table+'?'+urlencode(q)
        path=cache/(hashlib.sha256(url.encode()).hexdigest()+'.json')
        if not path.exists():
            if not allow_network:raise ValueError('Required product source page missing in offline cache')
            for attempt in range(3):
                try:
                    pace()
                    with urlopen(Request(url,headers={'User-Agent':'SiekhShuk/1.0 (produce prices)'}),timeout=24) as r:payload=json.load(r)
                    if not isinstance(payload.get('rows'),list):raise ValueError('missing data')
                    atomic(path,payload);break
                except HTTPError as error:
                    if attempt==2 or error.code not in {429,502,503,504}:raise
                    wait=60 if error.code==429 else 3
                    time.sleep(max(wait,int(error.headers.get('Retry-After','0') or 0)))
                except (OSError,ValueError):
                    if attempt==2:raise
                    time.sleep(1+attempt*2)
        data=json.loads(path.read_bytes())
        rows.extend(data['rows'])
        if not data.get('has_more'):return rows
        if not data['rows']:raise ValueError('Incomplete source pagination')
def verify_records(search,cache,allow_network=True):
    cols='chain,item_code,item_code_bare,item_name,manufacturer_item_description,is_weighted,item_type,unit_qty,quantity'
    rows=pages('prices_products',dict(q=search,is_weighted=1,current='true',columns=cols,order='chain,item_code'),cache,allow_network)
    out=[]
    for row in rows:
        key=match(row['item_name']);code=str(row['item_code_bare'] or '').lstrip('0') or '0'
        if key and str(row['is_weighted'])=='1' and code.isdigit() and kilogram(row['unit_qty'],row['quantity']):
            out.append((key,row['chain'],code))
    return out
def note(observations,store,key,amount,date,url,code):
    # Retain all distinct valid prices for the latest publication of each exact
    # chain-local code. A second conflicting report is not a cheaper offer.
    if type(amount) is not int or amount<=0 or not isinstance(date,str) or not FIRST_DATE.isoformat()<=date<=RUN_DATE.isoformat():return
    try:
        if datetime.strptime(date,'%Y-%m-%d').date().isoformat()!=date:return
    except ValueError:return
    code=str(code).lstrip('0') or '0'
    if not code.isascii() or not code.isdigit() or not isinstance(url,str) or not url.startswith('https://'):return
    codes=observations.setdefault(store,{}).setdefault(key,{})
    old=codes.get(code)
    if old is None or date>old['date']:
        codes[code]={'date':date,'amounts':{amount:{url}}}
    elif date==old['date']:
        old['amounts'].setdefault(amount,set()).add(url)

def project_observations(candidates,aliases):
    """Match the live selector: exclude conflicting exact codes; then select
    a separately verified code in the existing newest/cheapest order.
    """
    claims=defaultdict(set)
    for key,chains in aliases.items():
        for chain,codes in chains.items():
            for raw in codes:
                code=str(raw).lstrip('0') or '0'
                claims[(chain,code)].add(key)
    observations={}
    diagnostics={'conflictingCodes':0,'ambiguousAliases':0}
    for store,items in candidates.items():
        chain=store.split('|')[0]
        for key,codes in items.items():
            eligible=[]
            for code,record in codes.items():
                if claims.get((chain,code))!={key}:
                    diagnostics['ambiguousAliases']+=1
                    continue
                if len(record['amounts'])!=1:
                    diagnostics['conflictingCodes']+=1
                    continue
                amount,urls=next(iter(record['amounts'].items()))
                eligible.append({'agorot':amount,'date':record['date'],'sourceUrl':min(urls),'code':code})
            if eligible:
                eligible.sort(key=lambda q:(-datetime.strptime(q['date'],'%Y-%m-%d').toordinal(),q['agorot'],q['code']))
                observations.setdefault(store,{})[key]=eligible[0]
    return observations,diagnostics

def primary(path,aliases,obs):
    with gzip.open(path) as f:root=ElementTree.parse(f).getroot()
    chain='shufersal:shufersal'
    if root.findtext('ChainID')!='7290027600007':return
    store=str(int(root.findtext('StoreID')));sub=str(int(root.findtext('SubChainID')))
    raw_date=re.search(r'-(\d{8})-\d+\.gz$',path.name)[1]
    date=datetime.strptime(raw_date,'%Y%m%d').date().isoformat()
    for row in root.iter('Item'):
        g=row.findtext;key=match(g('ItemName'))
        if not key or g('bIsWeighted')!='1' or g('ItemStatus')=='0' or not kilogram(g('UnitQty'),g('Quantity')):continue
        code=str(g('ItemCode')).lstrip('0')
        if not code.isdigit():continue
        aliases[key][chain].add(code)
        note(obs,'|'.join([chain,sub,store]),key,agorot(g('ItemPrice')),date,'https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId='+store,code)
def market(entry,cache):
    chain,code_map=entry
    codes=set(code_map)
    cols='chain,sub_chain_id,store_id,item_code_bare,item_price,is_weighted,item_status,is_current,as_of'
    data=pages('prices_market',dict(chain=chain,item_code=','.join(sorted(codes)),is_weighted='1',current='true',columns=cols,order='chain,sub_chain_id,store_id,item_code_bare'),cache)
    return market_values(data,chain,code_map)
def market_values(data,chain,code_map):
    out=[]
    for row in data:
        code=str(row['item_code_bare']).lstrip('0')
        if row['chain']!=chain or code not in code_map or str(row['is_weighted'])!='1' or row['is_current'] is not True or str(row['item_status'])=='0':continue
        store='|'.join(str(row[k]) for k in ['chain','sub_chain_id','store_id'])
        url=BASE+'prices_market?'+urlencode(dict(chain=chain,sub_chain_id=row['sub_chain_id'],store_id=row['store_id'],item_code=code,date=row['as_of']))
        out.append((store,code_map[code],agorot(row['item_price']),row['as_of'],url,code))
    return out
def produce_photo_fields(product_id, photos):
    record=photos.get(product_id)
    if record is None:
        # Newly discovered weighed products may not yet have an attributed photo.
        # The UI already renders its explicit "Photo unavailable" placeholder.
        return {'imageStatus':'unavailable'}
    if not record.get('localPath') or not record.get('caption'):
        raise ValueError('Incomplete produce photo provenance: '+product_id)
    return {'image':record['localPath'],'imageCaption':record['caption']}

def save(aliases,candidates):
    obs,diagnostics=project_observations(candidates,aliases)
    print('Produce exact-code validation',json.dumps(diagnostics,sort_keys=True),flush=True)
    date=RUN_DATE.isoformat()
    mapping={k:{chain:sorted(codes) for chain,codes in v.items()} for k,v in aliases.items()}
    products=[]
    photos=json.loads((ROOT/'dist/data/produce-photo-provenance.json').read_text())
    for key,(name,search,pattern) in TERMS.items():
        id='produce:'+key
        if id not in mapping:continue
        products.append({'id':id,'name':name,'unit':'kg','kind':'weighed','size':'לפי ק״ג','category':'פירות וירקות','searchTerms':[search],'chainCount':len(mapping[id])})
        products[-1].update(produce_photo_fields(id,photos))
    atomic(ROOT/'server/produce-aliases.json',mapping)
    atomic(ROOT/'server/produce-observations.json',{'updated':date,'freshness':{'days':WINDOW_DAYS,'from':FIRST_DATE.isoformat(),'through':date},'stores':obs})
    atomic(ROOT/'dist/data/produce.json',{'updated':date,'freshness':{'days':WINDOW_DAYS,'from':FIRST_DATE.isoformat(),'through':date},'products':products})
    print(len(products),'products;',len(mapping.get('produce:orange',{})),'orange chains;',len(obs),'stores;',sum(len(r) for r in obs.values()),'observations',flush=True)
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--cache',type=Path,required=True)
    ap.add_argument('--primary-dir',type=Path)
    ap.add_argument('--primary-only',action='store_true')
    ap.add_argument('--cached-only',action='store_true',help='Rebuild from already collected source pages without network calls')
    args=ap.parse_args();args.cache.mkdir(exist_ok=True,parents=True)
    aliases=defaultdict(lambda:defaultdict(set));obs={}
    if args.primary_dir:
        for path in sorted(args.primary_dir.glob('PriceFull*.gz')):primary(path,aliases,obs)
    if args.primary_only:save(aliases,obs);return
    terms=list(dict.fromkeys(v[1] for v in TERMS.values()))
    with ThreadPoolExecutor(max_workers=3) as pool:
        for rows in pool.map(lambda t:verify_records(t,args.cache,not args.cached_only),terms):
            for key,chain,code in rows:aliases[key][chain].add(code)
    # A chain-local code cannot be assigned to two distinct produce types.
    claims=defaultdict(lambda:defaultdict(set))
    for key,chains in aliases.items():
        for chain,codes in chains.items():
            for code in codes:claims[chain][code].add(key)
    batches=[]
    for chain,sources in sorted(claims.items()):
        keys=[]
        for code,ids in sources.items():
            if len(ids)==1:keys.append((code,next(iter(ids))))
            else:
                for id in ids:aliases[id][chain].discard(code)
        keys.sort()
        for i in range(0,len(keys),18):batches.append((chain,dict(keys[i:i+18])))
    lookup={chain:{code:next(iter(ids)) for code,ids in codes.items() if len(ids)==1} for chain,codes in claims.items()}
    for path in args.cache.glob('*.json'):
        saved=json.loads(path.read_bytes())
        if saved.get('table')!='prices_market' or not saved.get('rows'):continue
        chain=saved['rows'][0]['chain']
        for row in market_values(saved['rows'],chain,lookup.get(chain,{})):note(obs,*row)
    save(aliases,obs)
    if args.cached_only:return
    def collect(pair):
        try:return market(pair,args.cache)
        except (OSError,ValueError) as error:
            print('Price source unavailable',pair[0],type(error).__name__,flush=True)
            return []
    with ThreadPoolExecutor(max_workers=2) as pool:
        for rows in pool.map(collect,batches):
            for row in rows:note(obs,*row)
    save(aliases,obs)
if __name__=='__main__':main()
