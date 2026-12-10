"""Persist selected regional physical branches' retailer-published full shelf price files."""
import gzip
import argparse
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import tempfile
from urllib.error import HTTPError
from urllib.request import urlopen
from xml.etree import ElementTree as ET
from retailer_fullfile import latest_file, parse_full_prices

ROOT=Path(__file__).resolve().parents[1]
DIRECTORY='https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId='
# Coverage in the country's north, centre and south, including the reported same-address case.
STORES=['229','380','114','159','248','118','226','92']


class FullFileLinks(HTMLParser):
    def __init__(self):
        super().__init__();self.candidates=[]
    def handle_starttag(self,tag,attrs):
        href=dict(attrs).get('href','')
        if tag=='a' and '/pricefull/' in href.lower(): self.candidates.append(href)


def one(number, valid_branches, saved, evidence_dir):
    url=DIRECTORY+number;links=FullFileLinks()
    with urlopen(url,timeout=22) as response:
        links.feed(response.read().decode('utf8'))
    identity,stamp,file,link=latest_file(links.candidates,number,url,valid_branches)
    # Each new collection reads its own source bytes; no cross-run temp cache.
    with urlopen(link,timeout=28) as response:
        content=response.read()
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


def refresh(output, valid_branches, evidence_dir=None, *, numbers=STORES, fetch_one=one):
    """All selected branches are required. Never report a fallback as a fresh collection.

    A failed branch leaves the previous file byte-for-byte unchanged. The caller
    (nightly_price_refresh) marks the source retained and can recover on schedule.
    Sequential requests stop immediately on any failure, including HTTP 429.
    """
    saved=json.loads(output.read_text()) if output.is_file() else {'codes':[],'stores':{}}
    if not numbers or len(set(numbers))!=len(numbers):
        raise ValueError('Invalid required retailer branch list')
    rows={}
    for number in numbers:
        try:
            identity,record=fetch_one(number,valid_branches,saved,evidence_dir)
            if (identity not in valid_branches or identity.rsplit('|',1)[-1]!=number
                    or identity in rows or not record.get('prices')):
                raise ValueError('Unexpected or empty required retailer branch')
        except (OSError,ValueError,TypeError,KeyError,ET.ParseError,EOFError) as error:
            reason=type(error).__name__
            if isinstance(error,HTTPError):
                reason+=' '+str(error.code)
            print('Required retailer branch unavailable:',number,reason,flush=True)
            if evidence_dir is not None:
                path=evidence_dir/(number+'.failure.json')
                path.write_text(json.dumps({'branchNumber':number,'error':reason})+'\n',encoding='utf-8')
            raise ValueError('Required retailer branch '+number+' unavailable: '+reason) from error
        rows[identity]=record
    # Retain the full branch set as well as validating the requested eight stores.
    if set(saved['stores'])-set(rows):
        raise ValueError('Previously verified retailer branch disappeared')
    codes=sorted({c for row in rows.values() for c in row['prices']})
    indices={c:i for i,c in enumerate(codes)}
    packed={sid:{**row,'prices':[x for c,p in sorted(row['prices'].items()) for x in (indices[c],p)]}
            for sid,row in rows.items()}
    data=json.dumps({'codes':codes,'stores':packed},separators=(',',':'))+'\n'
    # Even when called outside the nightly wrapper, never leave a partial file.
    temp=None
    try:
        with tempfile.NamedTemporaryFile('w',encoding='utf-8',dir=output.parent,delete=False) as f:
            temp=Path(f.name)
            f.write(data)
        temp.chmod(0o644)
        temp.replace(output)
    finally:
        if temp is not None:temp.unlink(missing_ok=True)
    print('Physical store files',len(packed),'distinct GTINs',len(codes),'observations',
          sum(len(r['prices'])//2 for r in packed.values()),[x['file'] for x in packed.values()])


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--diagnostic-dir',type=Path)
    args=parser.parse_args()
    evidence_dir=args.diagnostic_dir.resolve() if args.diagnostic_dir else None
    if evidence_dir is not None:
        if evidence_dir==ROOT or ROOT in evidence_dir.parents:raise ValueError('Diagnostics must remain outside repository')
        evidence_dir.mkdir(parents=True,exist_ok=False)
    valid_branches={s['id'] for s in json.loads((ROOT/'dist/data/branches.json').read_text())['stores'] if s['status']=='physical'}
    refresh(ROOT/'server/retailer-pricebooks.json',valid_branches,evidence_dir)


if __name__=='__main__':
    main()
