"""Persist selected regional physical branches' retailer-published full shelf price files."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from retailer_reconciliation import canonical, reconcile_items, check_branch
from laib_public import EXTRA as LAIB_EXPANSION
import city_public
from hashlib import sha256
import argparse
from http.client import HTTPException
from zoneinfo import ZoneInfo
import gzip
import io
import zlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import tempfile
from threading import Event
from urllib.parse import urlsplit
from urllib.request import urlopen
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
DIRECTORY='https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId='
# Coverage in the country's north, centre and south, including the reported same-address case.
EXPANSION={'269':'shufersal:shufersal|8|269'}
PUBLISHERS={'laib:victory':'7290696200003','laib:mshuk':'7290661400001','cerberus:ramilevi':'7290058140886',
            'citymarket:citymarket':city_public.EDI}
RAMI_STORES=(1,11,12,14,16,22,24,25,29,34,37,44,55,57,71,203,713,714,718,731)
DIRECT=[*city_public.BRANCHES,'laib:victory|1|1','laib:victory|1|35','laib:victory|1|75',
        'laib:mshuk|1|1','laib:mshuk|3|203','laib:mshuk|3|262',*sorted(LAIB_EXPANSION),
        *(f'cerberus:ramilevi|1|{store}' for store in RAMI_STORES)]
STORES=['229','380','114','159','248','118','226','92',*EXPANSION,*DIRECT]
VALID_BRANCHES={s['id'] for s in json.loads((ROOT/'dist/data/branches.json').read_text())['stores']
                if s['status']=='physical' and not s.get('retainedAsOf')}
CACHE=Path(tempfile.gettempdir())/'sal-shufersal-full-files'



class FullFileLinks(HTMLParser):
    def __init__(self):
        super().__init__();self.candidates=[]
    def handle_starttag(self,tag,attrs):
        href=dict(attrs).get('href','')
        if tag=='a' and '/pricefull/' in href.lower(): self.candidates.append(href)


def parse_price_xml(raw):
    try:
        return ET.fromstring(raw)
    except LookupError as error:
        # An unknown XML encoding is a failure of this file only.
        raise ValueError('Unsupported price file encoding') from error


def one(number, saved, audit, today):
    url=DIRECTORY+number;links=FullFileLinks();links.feed(urlopen(url,timeout=22).read().decode('utf8'))
    for link in links.candidates:
        file=urlsplit(link).path.split('/')[-1]
        m=re.fullmatch(r'PriceFull7290027600007-(\d+)-(\d+)-(\d{8})-?\d{4,6}\.gz',file,re.I)
        if m and str(int(m[2]))==number:break
    else:raise ValueError('Missing physical branch file '+number)
    dest=CACHE/file
    if not dest.is_file():
        content=urlopen(link,timeout=28).read(); gzip.decompress(content);dest.write_bytes(content)
    payload=dest.read_bytes()
    audit.update(file=file,sha256=sha256(payload).hexdigest())
    root=parse_price_xml(gzip.decompress(payload))
    if root.findtext('ChainID')!='7290027600007' or str(int(root.findtext('StoreID')))!=number or int(root.findtext('SubChainID'))!=int(m[1]):
        raise ValueError('Source branch mismatch')
    identity='shufersal:shufersal|'+str(int(m[1]))+'|'+number
    if number in EXPANSION and identity!=EXPANSION[number]:raise ValueError('Unexpected expansion subchain')
    if identity not in VALID_BRANCHES:raise ValueError('Retailer ID does not match the current independent branch directory')
    previous=saved['stores'].get(identity,{})
    if not previous and any(shufersal_number(sid,number) for sid in saved['stores']):
        raise ValueError('Branch subchain changed')
    prior=unpack(saved,previous)
    stamp=datetime.strptime(m[3],'%Y%m%d').date().isoformat()
    return identity,checked_book(identity,root,prior,previous,audit,stamp,today,url,file)


def checked_book(identity,root,prior,previous,audit,stamp,today,url,file,internal=None):
    prices,held,details=reconcile_items(root,prior,previous.get('reviewBaseline',{}))
    if internal:
        for code in internal:
            details['rejected'][code]=['unconfirmed_package_identity']
            if code in prior:details['missing'][code]=details['rejected'][code]
    audit.update(details,asOf=stamp)
    reasons=Counter(v[0] if len(v)==1 else 'multiple_reasons' for v in details['missing'].values())
    print('Retailer full-file diagnostics',json.dumps({'branch':identity,'file':file,'rawRows':details['rawRows'],
        'previous':len(prior),'candidate':len(prices),'missing':len(details['missing']),
        'added':len(details['added']),'missingReasons':dict(reasons)},sort_keys=True),flush=True)
    check_branch(prior,prices,previous.get('asOf'),stamp,today)
    withheld={code:stamp for code in (previous.get('withheld',{}).keys() | details['missing'].keys()
              | details['rejected'].keys()) - prices.keys()}
    return {'asOf':stamp,'sourceUrl':url,'file':file,'prices':prices,
                     'withheld':withheld,'reviewBaseline':held}


def unpack(saved,rec):
    items=rec.get('prices',[])
    return {saved['codes'][items[i]]:items[i+1] for i in range(0,len(items),2)}


def shufersal_number(sid,number):
    return sid.startswith('shufersal:shufersal|') and sid.rsplit('|',1)[-1]==number


def direct_book(sid,publication,saved,audit,today):
    file,url,payload=publication
    chain,sub,store=sid.split('|')
    match=re.fullmatch(r'PriceFull(\d+)-(\d+)-(\d+)-(\d{8})-(\d{6})\.gz',file,re.ASCII)
    if sid in city_public.BRANCHES:
        city_public.validate_file(sid,file,url,today)
    elif (not match or match[1]!=PUBLISHERS[chain] or str(int(match[2]))!=sub
            or str(int(match[3]))!=store or match[4]!=today.strftime('%Y%m%d')):
        raise ValueError('Unexpected publication identity or day')
    else:
        datetime.strptime(match[5],'%H%M%S')
    previous=saved['stores'].get(sid,{})
    if previous.get('asOf')==today.isoformat() and previous.get('file','')>file:
        raise ValueError('Same-day publication regression')
    with gzip.GzipFile(fileobj=io.BytesIO(payload)) as stream:
        raw=stream.read(40*1024*1024+1)
    if len(raw)>40*1024*1024 or b'<!DOCTYPE' in raw or b'\0' in raw:
        raise ValueError('Unexpected XML document')
    root=parse_price_xml(raw)
    if root.tag!='Root' or len(root.findall('Items'))!=1:
        raise ValueError('Retailer XML structure mismatch')
    if sid in city_public.BRANCHES:
        city_public.normalize(root,sid)
    elif any(len(root.findall(key))!=1 or root.findtext(key)!=value
             for key,value in zip(('ChainID','SubChainID','StoreID'),match.groups()[:3])):
        raise ValueError('Retailer XML identity mismatch')
    audit.update(file=file,sha256=sha256(payload).hexdigest())
    # Apply the same packaged-product identity check as archived_chain before
    # joining across retailers. Local codes can also have a valid check digit.
    items=root.find('Items')
    internal={canonical(row.findtext('ItemCode')) for row in items
              if row.findtext('ItemType')!='1' or row.findtext('bIsWeighted')!='0'}
    internal.discard(None)
    audit['sourceRows']=len(items)
    audit['unconfirmedPackageCodes']=len(internal)
    verified=ET.Element('Items')
    verified.extend(row for row in items if row.tag=='Item' and row.findtext('ItemType')=='1'
                    and canonical(row.findtext('ItemCode')) not in internal)
    return checked_book(sid,verified,unpack(saved,previous),previous,audit,today.isoformat(),today,url,file,internal)


def publications(today,ids,*,pause=None):
    if not ids:return {}
    if ids & city_public.BRANCHES.keys():return city_public.publications(today,ids)
    if next(iter(ids)).startswith('laib:'):
        from laib_public import publications as fetch
        return fetch(today,ids,pause=pause)
    from rami_public import publications as fetch
    return fetch(today,ids)


def direct_batch(ids,saved,today,blocked,retry,*,pause=None):
    allowed=(ids & VALID_BRANCHES)-blocked
    reused={sid for sid in allowed-retry if retry and saved['stores'].get(sid,{}).get('asOf')==today.isoformat()}
    try:
        files=publications(today,allowed-reused,pause=pause) if allowed-reused else {}
    except (OSError,ValueError,HTTPException) as error:
        print('::warning::Public directory unavailable',sorted(allowed-reused),type(error).__name__,
              type(getattr(error,'reason',error)).__name__,getattr(error,'code',''),flush=True)
        files={}
    results=[]
    for sid in sorted(ids):
        previous=saved['stores'].get(sid)
        audit={}
        if sid in reused:
            book={**previous,'prices':unpack(saved,previous)}
            audit['status']='reused'
        else:
            try:
                if sid not in allowed or sid not in files:raise ValueError('No verified file')
                book=direct_book(sid,files[sid],saved,audit,today)
                audit['status']='accepted'
            except (OSError,ValueError,ET.ParseError,EOFError,zlib.error) as error:
                book={**previous,'prices':unpack(saved,previous)} if previous else None
                audit.update(status='retained' if previous else 'skipped',reason=type(error).__name__)
                if sid not in allowed:audit['review']='disputed_branch'
                print('::warning::Retailer publication excluded',sid,type(error).__name__,flush=True)
        results.append((sid,book,audit))
    return results


def publisher_batch(groups,saved,today,blocked,retry):
    # Chains sharing the same public directory also share one request queue.
    pause=Event()
    return [row for ids in groups for row in direct_batch(ids,saved,today,blocked,retry,pause=pause)]


def safe(number, saved, today, retry=frozenset(), verified_shufersal=frozenset()):
    audit={}
    try:
        blocked = json.loads(os.environ.get("PRICE_BLOCKED_STORES", "[]"))
        if (number in EXPANSION and (EXPANSION[number] not in VALID_BRANCHES or EXPANSION[number] in blocked)
                or any(sid in saved["stores"] and shufersal_number(sid,number) for sid in blocked)):
            audit["review"] = "disputed_branch"
            raise ValueError("Branch identity awaiting review")
        for sid,rec in saved['stores'].items():
            if (retry and sid not in retry and shufersal_number(sid,number) and sid in VALID_BRANCHES
                    and (rec['asOf']==today.isoformat() or sid in verified_shufersal)):
                return sid,{**rec,'prices':unpack(saved,rec)},{'status':'reused'}
        sid,book=one(number,saved,audit,today)
        return sid,book,{**audit,'status':'accepted'}
    except (OSError,ValueError,ET.ParseError,TypeError,EOFError,HTTPException,zlib.error) as error:
        for sid,rec in saved['stores'].items():
            if shufersal_number(sid,number):
                print('Retaining prior retailer branch',number,type(error).__name__,flush=True)
                return sid,{**rec,'prices':unpack(saved,rec)},{**audit,'status':'retained','reason':type(error).__name__}
        if number in EXPANSION:
            print('::warning::New branch skipped',number,type(error).__name__,flush=True)
            return EXPANSION[number],None,{**audit,'status':'skipped','reason':type(error).__name__}
        raise


def main(today=None):
    today=today or datetime.now(ZoneInfo('Asia/Jerusalem')).date()
    parser=argparse.ArgumentParser()
    parser.add_argument('--retry-branches',nargs='+',default=[])
    parser.add_argument('--verified-shufersal',nargs='+',default=[])
    parser.add_argument('--audit',type=Path,default=Path(tempfile.gettempdir())/'retailer-branches.json')
    args=parser.parse_args()
    CACHE.mkdir(exist_ok=True)
    output=ROOT/'server/retailer-pricebooks.json'
    saved=json.loads(output.read_text()) if output.is_file() else {'codes':[],'stores':{}}
    retry=set(args.retry_branches)
    peers=set(args.verified_shufersal)
    blocked=set(json.loads(os.environ.get('PRICE_BLOCKED_STORES','[]')))
    with ThreadPoolExecutor(max_workers=4) as pool:
        by_host={}
        for chain in PUBLISHERS:
            ids={s for s in STORES if s.startswith(chain+'|')}
            if ids:by_host.setdefault(chain.split(':')[0],[]).append(ids)
        direct=[pool.submit(publisher_batch,groups,saved,today,blocked,retry) for groups in by_host.values()]
        results=list(pool.map(lambda n:safe(n,saved,today,retry,peers),[s for s in STORES if s.isdigit()]))
        for batch in direct:results.extend(batch.result())
    rows={sid:book for sid,book,_ in results if book is not None}
    audit={sid:report for sid,_,report in results}
    args.audit.write_text(json.dumps(audit,sort_keys=True))
    skipped={sid for sid,r in audit.items() if r['status']=='skipped'}
    if (len(audit)!=len(STORES) or set(rows)!=audit.keys()-skipped or saved['stores'].keys()-rows.keys()
            or not any(a['status'] in ('accepted','reused') for a in audit.values())):
        raise ValueError('No complete retailer update')
    codes=sorted({c for row in rows.values() for c in row['prices']});indices={c:i for i,c in enumerate(codes)}
    for row in rows.values():
        row['prices']=[x for c,p in sorted(row['prices'].items()) for x in (indices[c],p)]
    output.write_text(json.dumps({'codes':codes,'stores':rows},separators=(',',':'))+'\n')
    print('Physical store files',len(rows),'distinct GTINs',len(codes),'observations',sum(len(r['prices'])//2 for r in rows.values()),[x['file'] for x in rows.values()])


if __name__=='__main__':
    main()
