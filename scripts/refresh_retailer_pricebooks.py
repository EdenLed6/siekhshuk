"""Persist selected regional physical branches' retailer-published full shelf price files."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import gzip
import argparse
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import tempfile
from urllib.request import urlopen
from xml.etree import ElementTree as ET
from retailer_fullfile import latest_file, parse_full_prices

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


def one(number):
    url=DIRECTORY+number;links=FullFileLinks();links.feed(urlopen(url,timeout=22).read().decode('utf8'))
    identity,stamp,file,link=latest_file(links.candidates,number,url,VALID_BRANCHES)
    dest=CACHE/file
    if not dest.is_file():
        content=urlopen(link,timeout=28).read();gzip.decompress(content);dest.write_bytes(content)
    content=dest.read_bytes()
    root=ET.fromstring(gzip.decompress(content))
    if root.findtext('ChainID')!='7290027600007' or str(int(root.findtext('StoreID')))!=number or str(int(root.findtext('SubChainID')))!=identity.split('|')[1]:
        raise ValueError('Source branch mismatch')
    previous=saved['stores'].get(identity,{})
    previous_codes={saved['codes'][previous['prices'][i]] for i in range(0,len(previous.get('prices',[])),2)}
    prices,report=parse_full_prices(root,previous_codes)
    report.update(branch=identity,file=file,asOf=stamp.date().isoformat(),sha256=hashlib.sha256(content).hexdigest())
    if evidence_dir is not None:
        # Exact missing identifiers and provenance only; no rejected price amounts.
        path=evidence_dir/(number+'.json')
        path.write_text(json.dumps(report,sort_keys=True,ensure_ascii=False)+'\n',encoding='utf-8')
    print('Retailer full-file diagnostics',json.dumps({k:v for k,v in report.items() if k!='missingIdentities'},sort_keys=True),flush=True)
    if not prices:raise ValueError('Empty retailer price publication')
    return identity,{'asOf':stamp.date().isoformat(),'sourceUrl':url,'file':file,'prices':prices}


parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--diagnostic-dir',type=Path)
args=parser.parse_args()
evidence_dir=args.diagnostic_dir.resolve() if args.diagnostic_dir else None
if evidence_dir is not None:
    if evidence_dir==ROOT or ROOT in evidence_dir.parents:raise ValueError('Diagnostics must remain outside repository')
    evidence_dir.mkdir(parents=True,exist_ok=False)

output=ROOT/'server/retailer-pricebooks.json'
saved=json.loads(output.read_text()) if output.is_file() else {'codes':[],'stores':{}}
def safe(n):
    try:return one(n)
    except (OSError,ValueError,ET.ParseError,EOFError) as error:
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
