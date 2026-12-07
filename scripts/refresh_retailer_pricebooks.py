"""Persist selected regional physical branches' retailer-published full shelf price files."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from decimal import Decimal, InvalidOperation
import gzip
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import tempfile
from urllib.parse import urlsplit
from urllib.request import urlopen
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
DIRECTORY='https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId='
# Coverage in the country's north, centre and south, including the reported same-address case.
STORES=['229','380','114','159','248','118','226','92']
VALID_BRANCHES={s['id'] for s in json.loads((ROOT/'dist/data/branches.json').read_text())['stores'] if s['status']=='physical'}
CACHE=Path(tempfile.gettempdir())/'sal-shufersal-full-files'
CACHE.mkdir(exist_ok=True)


class FullFileLinks(HTMLParser):
    def __init__(self):
        super().__init__();self.candidates=[]
    def handle_starttag(self,tag,attrs):
        href=dict(attrs).get('href','')
        if tag=='a' and '/pricefull/' in href.lower(): self.candidates.append(href)


def canonical(code):
    if not re.fullmatch(r'\d{7,8}|\d{11,14}',code or ''):return None
    if len(code) in (7,11):code='0'+code
    if (not code.strip('0') or (len(code)>=12 and 20<=int(code.zfill(14)[1:3])<=29) or
        sum(int(c)*(3 if i%2 else 1) for i,c in enumerate(reversed(code)))%10): return None
    return code.lstrip('0')


def one(number):
    url=DIRECTORY+number;links=FullFileLinks();links.feed(urlopen(url,timeout=22).read().decode('utf8'))
    for link in links.candidates:
        file=urlsplit(link).path.split('/')[-1]
        m=re.fullmatch(r'PriceFull7290027600007-(\d+)-(\d+)-(\d{8})-?\d{4,6}\.gz',file,re.I)
        if m and str(int(m[2]))==number:break
    else:raise ValueError('Missing physical branch file '+number)
    dest=CACHE/file
    if not dest.is_file():
        content=urlopen(link,timeout=28).read(); gzip.decompress(content);dest.write_bytes(content)
    root=ET.fromstring(gzip.decompress(dest.read_bytes()))
    if root.findtext('ChainID')!='7290027600007' or str(int(root.findtext('StoreID')))!=number or int(root.findtext('SubChainID'))!=int(m[1]):
        raise ValueError('Source branch mismatch')
    identity='shufersal:shufersal|'+str(int(m[1]))+'|'+number
    if identity not in VALID_BRANCHES:raise ValueError('Retailer ID does not match the current independent branch directory')
    prices={}; rejected=set()
    previous=saved['stores'].get(identity, {})
    previous_codes={saved['codes'][previous['prices'][i]] for i in range(0,len(previous.get('prices', [])),2)}
    prior_rejections={}
    def note_rejection(code, reason):
        if code in previous_codes:
            prior_rejections.setdefault(code,set()).add(reason)
    raw_rows=0
    for item in root.iter('Item'):
        raw_rows+=1
        code=canonical(item.findtext('ItemCode'))
        if not code:continue
        if item.findtext('bIsWeighted')!='0':
            note_rejection(code,'weighted_or_unknown_unit');continue
        if item.findtext('ItemStatus')=='0':
            note_rejection(code,'explicitly_inactive');continue
        try:price=Decimal(item.findtext('ItemPrice'))*100
        except (InvalidOperation,TypeError):
            note_rejection(code,'invalid_price');continue
        if not price.is_finite() or price!=int(price) or price<=0:
            note_rejection(code,'invalid_price');continue
        if code in prices and prices[code]!=int(price):rejected.add(code)
        prices[code]=int(price)
    for c in rejected:
        prices.pop(c,None)
        note_rejection(c,'conflicting_prices')
    # A missing canonical GTIN may be absent from the publication or no longer
    # parseable as the same GTIN. Do not infer stock status from absence alone.
    missing=previous_codes-prices.keys()
    reasons=Counter()
    for code in missing:
        flags=prior_rejections.get(code,set())
        reasons[next(iter(flags)) if len(flags)==1 else ('multiple_reasons' if flags else 'absent_or_unparseable')]+=1
    print('Retailer full-file diagnostics',json.dumps({'branch':identity,'file':file,'rawRows':raw_rows,
        'previous':len(previous_codes),'candidate':len(prices),'missing':len(missing),
        'added':len(prices.keys()-previous_codes),'missingReasons':dict(reasons)},sort_keys=True),flush=True)
    if not prices:raise ValueError('Empty retailer price publication')
    return identity,{'asOf':datetime.strptime(m[3],'%Y%m%d').date().isoformat(),'sourceUrl':url,'file':file,'prices':prices}


output=ROOT/'server/retailer-pricebooks.json'
saved=json.loads(output.read_text()) if output.is_file() else {'codes':[],'stores':{}}
def safe(n):
    try:return one(n)
    except (OSError,ValueError) as error:
        print(n,error,flush=True)
        for sid,rec in saved['stores'].items():
            if sid.rsplit('|',1)[-1]==n:
                return sid,{**rec,'prices':{saved['codes'][rec['prices'][i]]:rec['prices'][i+1] for i in range(0,len(rec['prices']),2)}}
        return None

with ThreadPoolExecutor(max_workers=3) as pool:rows=dict(x for x in pool.map(safe,STORES) if x)
if not rows:raise ValueError('No verified retailer pricebooks')
codes=sorted({c for row in rows.values() for c in row['prices']});indices={c:i for i,c in enumerate(codes)}
for row in rows.values():
    row['prices']=[x for c,p in sorted(row['prices'].items()) for x in (indices[c],p)]
output.write_text(json.dumps({'codes':codes,'stores':rows},separators=(',',':'))+'\n')
print('Physical store files',len(rows),'distinct GTINs',len(codes),'observations',sum(len(r['prices'])//2 for r in rows.values()),[x['file'] for x in rows.values()])
