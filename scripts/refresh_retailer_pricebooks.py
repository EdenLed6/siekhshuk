"""Persist selected regional physical branches' retailer-published full shelf price files."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from retailer_reconciliation import reconcile_items, check_branch
from hashlib import sha256
import argparse
from http.client import IncompleteRead
from zoneinfo import ZoneInfo
import gzip
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.parse import urlsplit
from urllib.request import urlopen
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
DIRECTORY='https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId='
# Coverage in the country's north, centre and south, including the reported same-address case.
EXPANSION={'269':'shufersal:shufersal|8|269'}
STORES=['229','380','114','159','248','118','226','92',*EXPANSION]
VALID_BRANCHES={s['id'] for s in json.loads((ROOT/'dist/data/branches.json').read_text())['stores']
                if s['status']=='physical' and not s.get('retainedAsOf')}
CACHE=Path(tempfile.gettempdir())/'sal-shufersal-full-files'



class FullFileLinks(HTMLParser):
    def __init__(self):
        super().__init__();self.candidates=[]
    def handle_starttag(self,tag,attrs):
        href=dict(attrs).get('href','')
        if tag=='a' and '/pricefull/' in href.lower(): self.candidates.append(href)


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
    root=ET.fromstring(gzip.decompress(payload))
    if root.findtext('ChainID')!='7290027600007' or str(int(root.findtext('StoreID')))!=number or int(root.findtext('SubChainID'))!=int(m[1]):
        raise ValueError('Source branch mismatch')
    identity='shufersal:shufersal|'+str(int(m[1]))+'|'+number
    if number in EXPANSION and identity!=EXPANSION[number]:raise ValueError('Unexpected expansion subchain')
    if identity not in VALID_BRANCHES:raise ValueError('Retailer ID does not match the current independent branch directory')
    previous=saved['stores'].get(identity,{})
    if not previous and any(sid.rsplit('|',1)[-1]==number for sid in saved['stores']):
        raise ValueError('Branch subchain changed')
    prior=unpack(saved,previous)
    stamp=datetime.strptime(m[3],'%Y%m%d').date().isoformat()
    prices,held,details=reconcile_items(root,prior,previous.get('reviewBaseline',{}))
    audit.update(details,asOf=stamp)
    reasons=Counter(v[0] if len(v)==1 else 'multiple_reasons' for v in details['missing'].values())
    print('Retailer full-file diagnostics',json.dumps({'branch':identity,'file':file,'rawRows':details['rawRows'],
        'previous':len(prior),'candidate':len(prices),'missing':len(details['missing']),
        'added':len(details['added']),'missingReasons':dict(reasons)},sort_keys=True),flush=True)
    check_branch(prior,prices,previous.get('asOf'),stamp,today)
    withheld={code:stamp for code in (previous.get('withheld',{}).keys() | details['missing'].keys()
              | details['rejected'].keys()) - prices.keys()}
    return identity,{'asOf':stamp,'sourceUrl':url,'file':file,'prices':prices,
                     'withheld':withheld,'reviewBaseline':held}


def unpack(saved,rec):
    items=rec.get('prices',[])
    return {saved['codes'][items[i]]:items[i+1] for i in range(0,len(items),2)}


def safe(number, saved, today):
    audit={}
    try:
        blocked = json.loads(os.environ.get("PRICE_BLOCKED_STORES", "[]"))
        if (number in EXPANSION and (EXPANSION[number] not in VALID_BRANCHES or EXPANSION[number] in blocked)
                or any(sid in saved["stores"] and sid.rsplit("|",1)[-1] == number for sid in blocked)):
            audit["review"] = "disputed_branch"
            raise ValueError("Branch identity awaiting review")
        sid,book=one(number,saved,audit,today)
        return sid,book,{**audit,'status':'accepted'}
    except (OSError,ValueError,ET.ParseError,TypeError,EOFError,IncompleteRead) as error:
        for sid,rec in saved['stores'].items():
            if sid.rsplit('|',1)[-1]==number:
                print('Retaining prior retailer branch',number,type(error).__name__,flush=True)
                return sid,{**rec,'prices':unpack(saved,rec)},{**audit,'status':'retained','reason':type(error).__name__}
        if number in EXPANSION:
            print('::warning::New branch skipped',number,type(error).__name__,flush=True)
            return EXPANSION[number],None,{**audit,'status':'skipped','reason':type(error).__name__}
        raise


def main(today=None):
    today=today or datetime.now(ZoneInfo('Asia/Jerusalem')).date()
    parser=argparse.ArgumentParser()
    parser.add_argument('--audit',type=Path,default=Path(tempfile.gettempdir())/'retailer-branches.json')
    args=parser.parse_args()
    CACHE.mkdir(exist_ok=True)
    output=ROOT/'server/retailer-pricebooks.json'
    saved=json.loads(output.read_text()) if output.is_file() else {'codes':[],'stores':{}}
    with ThreadPoolExecutor(max_workers=3) as pool:
        results=list(pool.map(lambda n:safe(n,saved,today),STORES))
    rows={sid:book for sid,book,_ in results if book is not None}
    audit={sid:report for sid,_,report in results}
    args.audit.write_text(json.dumps(audit,sort_keys=True))
    skipped={sid for sid,r in audit.items() if r['status']=='skipped'}
    if (len(audit)!=len(STORES) or set(rows)!=audit.keys()-skipped or saved['stores'].keys()-rows.keys()
            or not any(a['status']=='accepted' for a in audit.values())):
        raise ValueError('No complete retailer update')
    codes=sorted({c for row in rows.values() for c in row['prices']});indices={c:i for i,c in enumerate(codes)}
    for row in rows.values():
        row['prices']=[x for c,p in sorted(row['prices'].items()) for x in (indices[c],p)]
    output.write_text(json.dumps({'codes':codes,'stores':rows},separators=(',',':'))+'\n')
    print('Physical store files',len(rows),'distinct GTINs',len(codes),'observations',sum(len(r['prices'])//2 for r in rows.values()),[x['file'] for x in rows.values()])


if __name__=='__main__':
    main()
