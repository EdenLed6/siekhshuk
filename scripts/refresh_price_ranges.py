"""Summarize eligible shelf observations for catalog GTINs from current public chain exports."""
import argparse
import collections
import concurrent.futures
import csv
import itertools
import zlib
import datetime
import gzip
import html
from xml.etree import ElementTree
import io
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import time
import urllib.parse
import urllib.request

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'dist/data'
AGG='https://www.over.org.il/api/prices/'
APPEND='https://www.over.org.il/api/append/'
TODAY=datetime.datetime.now(datetime.timezone.utc).date()
EARLIEST=(TODAY-datetime.timedelta(days=29)).isoformat()
def dump_json(path,value):
    temp=path.with_suffix('.tmp');temp.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n');temp.replace(path)
def read_json(file):return json.loads(file.read_text())

def download(chain,table,cache,sample_limit=0):
    source=APPEND+chain['dataset_id']+'/download.csv?'+urllib.parse.urlencode({'current':'true','table':table})
    file=cache/(chain['dataset_id']+'-'+table+'.csv.gz')
    if file.is_file():return file
    if sample_limit and table=='מחירים':
        file=cache/(chain['dataset_id']+'-מחירים.'+str(sample_limit)+'.sample.csv.gz')
        if file.is_file():return file
    tmp=file.with_suffix('.part')
    for attempt in range(2):
        try:
            req=urllib.request.Request(source,headers={'Accept-Encoding':'gzip','User-Agent':'SiekhShuk shelf index/1.0'})
            with urllib.request.urlopen(req,timeout=70) as response, tmp.open('wb') as stream:
                if 'text/csv' not in response.headers.get('Content-Type',''):raise ValueError('Not a price CSV')
                if sample_limit and table=='מחירים':
                    source_body=gzip.GzipFile(fileobj=response) if response.headers.get('Content-Encoding')=='gzip' else response
                    with io.TextIOWrapper(source_body,encoding='utf-8-sig',newline='') as text, gzip.GzipFile(fileobj=stream,mode='wb') as packed:
                        with io.TextIOWrapper(packed,encoding='utf-8',newline='') as output:
                            csv.writer(output).writerows(itertools.islice(csv.reader(text),1+sample_limit))
                elif response.headers.get('Content-Encoding')=='gzip':shutil.copyfileobj(response,stream,1024*256)
                else:
                    with gzip.GzipFile(fileobj=stream,mode='wb') as packed:shutil.copyfileobj(response,packed,1024*256)
            with gzip.open(tmp,'rb') as check:
                while check.read(1024*1024):pass
            tmp.replace(file);return file
        except (OSError,EOFError,ValueError) as err:
            if getattr(err,'code',None)==429 or attempt==1:raise
            time.sleep(2)
    raise RuntimeError('download failed')

def download_all(chains,cache,sample_limit):
    # Sequential bounded requests. A 429 ends this collection pass; never
    # retry the rate-limited provider or continue through queued chains.
    for c in chains:
        for t in ('כיסוי יומי','מוצרים','מחירים'):
            try:
                file=download(c,t,cache,sample_limit)
                print('Ready',c['chain'],t,file.stat().st_size,flush=True)
            except Exception as err:
                print('Unavailable',c['chain'],t,str(err),flush=True)
                if getattr(err,'code',None)==429:
                    print('Weekly export collection stopped after HTTP 429; cached files only',flush=True)
                    return False
            time.sleep(2.1)
    return True


def parse_cents(value):
    s=str(value or '')
    if not re.fullmatch(r'\d{1,7}(?:\.\d+)?',s):return None
    main,_,fraction=s.partition('.')
    if fraction[2:].strip('0'):return None
    amount=int(main)*100+int((fraction+'00')[:2])
    return amount or None


def valid_date(value):
    s=str(value or '')[:10]
    if not re.fullmatch(r'20\d{2}-\d\d-\d\d',s):return ''
    try:date=datetime.date.fromisoformat(s)
    except ValueError:return ''
    return s if date<=TODAY else ''


def rows(file):
    with gzip.open(file,mode='rt',encoding='utf-8-sig',newline='') as f:
        yield from csv.DictReader(f)


def sampled_rows(file,limit):
    # An HTTPS stream can still be open when publishing a bounded interim sample.
    # Only entire CSV records from the declared current-price export enter the sample.
    part=file.with_suffix('.part')
    if file.exists():yield from itertools.islice(rows(file),limit);return
    if not part.is_file():return
    dec=zlib.decompressobj(16+zlib.MAX_WBITS)
    raw=bytearray()
    with part.open('rb') as stream:
        while (block:=stream.read(256*1024)):
            raw.extend(dec.decompress(block))
            if raw.count(b'\n')>limit:break
    if b'\n' not in raw:return
    text=bytes(raw[:raw.rfind(b'\n')+1]).decode('utf-8-sig')
    yield from itertools.islice(csv.DictReader(io.StringIO(text)),limit)


def branch_archive_coverage(expected, actual, physical, *, sampled=False, malformed=False, duplicates=()):
    """Count-consistency is necessary, not sufficient, for inferring omissions."""
    duplicates=set(duplicates)
    result={}
    for pair in physical:
        count=expected.get(pair)
        seen=actual.get(pair,0)
        if sampled: status='sampled'
        elif malformed: status='malformed-source'
        elif count is None or type(count) is not int or count<=0: status='missing-count'
        elif seen<count: status='short'
        elif seen>count: status='excess'
        elif pair in duplicates: status='duplicate-identity'
        else: status='count-consistent'
        result[pair]={'status':status,'expected':count,'observed':seen}
    return result


def archived_chain(chain,cache,allowed,stores,sample_limit=0):
    names=['מוצרים','כיסוי יומי','מחירים']
    files=[cache/(chain['dataset_id']+'-'+name+'.csv.gz') for name in names]
    partial=not files[2].is_file()
    saved_sample=cache/(chain['dataset_id']+'-מחירים.'+str(sample_limit)+'.sample.csv.gz')
    if partial and sample_limit and saved_sample.is_file():files[2]=saved_sample
    if not all(p.is_file() for p in files[:2]) or (partial and (not sample_limit or not (files[2].exists() or files[2].with_suffix('.part').is_file()))):return None
    products=set();invalid=set()
    for r in rows(files[0]):
        code=r['item_code'].lstrip('0')
        if code not in allowed or r.get('last_seen_date'):continue
        if r.get('item_type')=='1' and r.get('is_weighted')=='0':products.add(code)
        else:invalid.add(code)
    products.difference_update(invalid)
    publications={};ambiguous=set()
    for r in rows(files[1]):
        pair=r['sub_chain_id'],r['store_id']
        if pair not in stores or not r.get('price_file'):continue
        stamp=r.get('price_file_time') or ''
        date=valid_date(stamp)
        if not date:continue
        # Collection/snapshot dates are not price publication dates.
        raw_count=r.get('price_items') or ''
        expected=int(raw_count) if raw_count.isascii() and raw_count.isdigit() and len(raw_count)<=9 else None
        value=(stamp,r['price_file'],expected)
        prior=publications.get(pair)
        if prior is None or stamp>prior[0]:
            publications[pair]=value;ambiguous.discard(pair)
        elif stamp==prior[0] and value!=prior:
            ambiguous.add(pair)
    dates={pair:valid_date(v[0]) for pair,v in publications.items() if pair not in ambiguous}
    expected={pair:v[2] for pair,v in publications.items() if pair in dates}
    branch_prices={};actual=collections.Counter();duplicates=set();malformed=False
    foundRows=0
    observed=0
    for r in (sampled_rows(files[2],sample_limit) if partial else rows(files[2])):
        observed+=1
        if None in r or any(val is None for val in r.values()):
            malformed=True;continue
        pair=r['sub_chain_id'],r['store_id']
        if pair not in stores or r.get('last_seen_date'):continue
        # Count all current rows, not just catalog-eligible barcodes.
        actual[pair]+=1
        code=r['item_code'].lstrip('0')
        if code not in products or pair not in dates:continue
        foundRows+=1
        per=branch_prices.setdefault(pair,{})
        price=parse_cents(r['item_price']) if str(r['item_status']).strip()!='0' else None
        if code in per:
            duplicates.add(pair)
            if per[code]!=price:price=None
        per[code]=price
    if not foundRows and products and stores:print('No qualifying shelf rows',chain['chain'],flush=True)
    if not observed:return None
    coverage=branch_archive_coverage(expected,actual,stores,sampled=partial,malformed=malformed,duplicates=duplicates)
    for pair in ambiguous:coverage[pair]['status']='ambiguous-publication'
    return ({stores[p]:(dates[p],branch_prices.get(p,{})) for p in dates},partial,observed,
            {stores[p]:value for p,value in coverage.items()})


ONLINE_SOURCE='https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=413'
ONLINE_ID='shufersal:shufersal|2|413'

def online_file(cache,offline):
    candidates=sorted(cache.glob('PriceFull7290027600007-002-413-*.gz'),reverse=True)
    if not offline:
        try:
            listing=urllib.request.urlopen(ONLINE_SOURCE,timeout=20).read().decode()
            for href in re.findall(r'href="([^"]+)"',listing):
                url=html.unescape(href); name=urllib.parse.urlsplit(url).path.rsplit('/',1)[-1]
                if not re.fullmatch(r'PriceFull7290027600007-002-413-\d{8}-\d{6}\.gz',name):continue
                f=cache/name
                if not f.is_file():
                    body=urllib.request.urlopen(url,timeout=30).read();gzip.decompress(body);f.write_bytes(body)
                return f
        except (OSError,ValueError):pass
    return candidates[0] if candidates else None

def online_quotes(cache,wanted,offline):
    path=online_file(cache,offline)
    if not path:return {},''
    m=re.search(r'-(\d{8})-\d{6}\.gz$',path.name)
    date=datetime.datetime.strptime(m[1],'%Y%m%d').date().isoformat()
    with gzip.open(path,'rb') as source:root=ElementTree.parse(source).getroot()
    if (root.findtext('ChainID'),root.findtext('SubChainID'),root.findtext('StoreID'))!=('7290027600007','002','413'):raise ValueError('Incorrect online pricebook identity')
    values={}
    for item in root.iter('Item'):
        code=(item.findtext('ItemCode') or '').lstrip('0')
        if code not in wanted:continue
        amount=parse_cents(item.findtext('ItemPrice')) if item.findtext('bIsWeighted')=='0' and item.findtext('ItemType')=='1' and item.findtext('ItemStatus')!='0' else None
        if code in values and values[code]!=amount:amount=None
        values[code]=amount
    return {k:v for k,v in values.items() if v},date

def merge_archive_with_national(national, archive, partial=False):
    """Compare exact branch/code observations, without backdating newer facts."""
    if archive is None:
        return dict(national)
    stamp, prices = archive
    result = {code:(amount,stamp) for code,amount in prices.items()}
    for code,(amount,date) in national.items():
        if code not in result:
            if partial or date>stamp:
                result[code]=(amount,date)
            continue
        old_amount,old_date=result[code]
        if date>old_date:
            result[code]=(amount,date)
        elif date==old_date and amount!=old_amount:
            result[code]=(None,date)
    return result


def aggregate(chains,cache,sample_limit,offline):
    directory=read_json(DATA/'branches.json')
    store_ids=[s['id'] for s in directory['stores'] if s['status']=='physical']
    store_idx={s:i for i,s in enumerate(store_ids)}
    allowed={r[0].lstrip('0') for r in read_json(DATA/'assortment.json')['rows']}
    allowed.update(p['id'].lstrip('0') for p in read_json(DATA/'catalog.json')['products'])
    core=read_json(DATA/'branch-prices.json'); books=read_json(ROOT/'server/retailer-pricebooks.json')
    produce_path=ROOT/'server/produce-observations.json';produce=read_json(produce_path)['stores'] if produce_path.exists() else {}
    sample={} # code -> [min,max,count,firstDate,lastDate,chainIdxBitset,minSid,maxSid,minSourceCode,maxSourceCode]
    def add(code,amount,when,sid,chain_bit,source_code=None):
        if not isinstance(amount,int) or amount<1 or not when or not EARLIEST<=when<=str(TODAY) or sid not in store_idx:return
        store=store_idx[sid]
        entry=sample.get(code)
        if not entry:
            sample[code]=[amount,amount,1,when,when,chain_bit,store,store,source_code,source_code];return
        if amount<entry[0] or (amount==entry[0] and store<entry[6]):entry[0],entry[6],entry[8]=amount,store,source_code
        if amount>entry[1] or (amount==entry[1] and store<entry[7]):entry[1],entry[7],entry[9]=amount,store,source_code
        entry[2]+=1;entry[3]=min(entry[3],when);entry[4]=max(entry[4],when);entry[5]|=chain_bit
    done=[];sampled={};store_count=set();archive_checks={}
    for i,chain in enumerate(chains):
        branches={tuple(s.split('|')[1:]):s for s in store_ids if s.split('|')[0]==chain['chain']}
        result=archived_chain(chain,cache,allowed,branches,sample_limit)
        source,partial,observed,coverage=result or (None,False,0,{})
        if partial:sampled[chain['chain']]=observed
        elif source is not None:done.append(chain['chain'])
        counts=collections.Counter(v['status'] for v in coverage.values())
        if source is None:counts['no-archive']=len(branches)
        archive_checks[chain['chain']]=dict(sorted(counts.items()))
        for sid in branches.values():
            national={}
            a=core['stores'].get(sid,[])
            for j in range(0,len(a),3):
                code=core['codes'][a[j]].lstrip('0')
                if code in allowed:
                    national[code]=(a[j+1],core['dates'][a[j+2]])
            count_consistent=coverage.get(sid,{}).get('status')=='count-consistent'
            observations=merge_archive_with_national(national,source.get(sid) if source is not None else None,not count_consistent)
            book=books['stores'].get(sid)
            if book:
                items=book['prices']
                for j in range(0,len(items),2):
                    code=books['codes'][items[j]];amount=items[j+1]
                    if code not in allowed:continue
                    prior=observations.get(code); date=book['asOf']
                    if not prior or date>prior[1]:observations[code]=(amount,date)
                    elif date==prior[1] and amount!=prior[0]:observations[code]=(None,date)
            for code,(amount,date) in observations.items():
                if amount and EARLIEST<=date<=str(TODAY):add(code,amount,date,sid,1<<i);store_count.add(sid)
            for code,o in produce.get(sid,{}).items():
                if valid_date(o.get('date')) and o['date']>=EARLIEST and o.get('sourceUrl') and o.get('code') and isinstance(o.get('agorot'),int) and o['agorot']>0:
                    add(code,o['agorot'],o['date'],sid,1<<i,str(o['code']));store_count.add(sid)
    physical_count=sum(not k.startswith('produce:') for k in sample)
    quotes,online_date=online_quotes(cache,allowed-set(sample),offline)
    if not online_date or not EARLIEST<=online_date<=str(TODAY):quotes={}
    if quotes:
        store_idx[ONLINE_ID]=len(store_ids);store_ids.append(ONLINE_ID)
        for k,price in quotes.items():add(k,price,online_date,ONLINE_ID,1<<len(chains))
    dates=sorted({date for r in sample.values() for date in r[3:5]})
    data={}
    for code,row in sorted(sample.items()):
        row[3]=dates.index(row[3]);row[4]=dates.index(row[4]);row[5]=row[5].bit_count()
        data[code]=row if row[8] else row[:8]
    summary={'catalogPackages':len(allowed),'pricedPackages':sum(not k.startswith('produce:') for k in data),'pricedProduce':sum(k.startswith('produce:') for k in data),
             'branches':len(store_count),'observations':sum(r[2] for r in data.values()),'fullChainArchives':done,
             'sampledRowsByChain':sampled,'archiveBranchCompleteness':archive_checks,'freshnessDays':30,'firstEligibleDate':EARLIEST,'physicalFeeds':len(chains),'physicalPackageRanges':physical_count,'onlineOnlyPrices':len(quotes),'generatedOn':str(TODAY)}
    dump_json(DATA/'price-ranges.json',{'onlineStoreId':ONLINE_ID,'onlineSourceUrl':ONLINE_SOURCE,'dates':dates,'stores':store_ids,'rows':data,'coverage':summary})
    print('Index',summary,flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache',type=Path,default=Path(tempfile.gettempdir())/('sal-range-'+str(TODAY)))
    parser.add_argument('--chains-json',type=Path)
    parser.add_argument('--offline',action='store_true')
    parser.add_argument('--shadow-evidence-dir',type=Path,help='Retain bounded diagnostic source files outside the repository')
    parser.add_argument('--sample-rows',type=int,default=0,help='Bound the number of complete price records downloaded for each uncached chain. Sourced sample sizes are recorded.')
    args=parser.parse_args();args.cache.mkdir(parents=True,exist_ok=True)
    if args.offline and not args.chains_json:
        parser.error('--offline requires --chains-json; no network lookup is permitted')
    source=read_json(args.chains_json) if args.chains_json else json.load(urllib.request.urlopen(AGG+'chains',timeout=20))
    physical=read_json(DATA/'branches.json')['coverage']['byChain']
    chains=[c for c in source['chains'] if physical.get(c['chain'],{}).get('physical')]
    # Start with networks carrying the broadest assortment.
    priorities={'cerberus:ramilevi':0,'laib:victory':1,'shufersal:shufersal':2,'carrefour:carrefour':3,'cerberus:tivtaam':4}
    chains.sort(key=lambda c:priorities.get(c['chain'],5))
    if args.sample_rows<0:parser.error('--sample-rows must be nonnegative')
    collection_finished = args.offline or download_all(chains,args.cache,args.sample_rows)
    # After upstream throttling, finish diagnostics using cached evidence only.
    aggregate(chains,args.cache,args.sample_rows,args.offline or not collection_finished)
    if args.shadow_evidence_dir is not None:
        from weekly_evidence import capture_weekly
        output=args.shadow_evidence_dir.resolve()
        if output==ROOT or ROOT in output.parents:
            raise ValueError('Evidence must be outside the repository')
        manifest=capture_weekly(args.cache,output,chains,str(TODAY))
        print('Weekly shadow evidence',json.dumps({'complete':manifest['complete'],'copiedBytes':manifest['copiedBytes'],'chains':[{k:c[k] for k in ('chain','status')} for c in manifest['chains']],'online':manifest['online']['status']},ensure_ascii=False),flush=True)

if __name__=='__main__':main()
