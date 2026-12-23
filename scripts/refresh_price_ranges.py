"""Summarize eligible shelf observations for catalog GTINs from current public chain exports."""
import argparse
from http.client import IncompleteRead
import collections
import concurrent.futures
import csv
import itertools
import zlib
import datetime
from email.utils import parsedate_to_datetime
import math
import gzip
import hashlib
import html
from xml.etree import ElementTree
import io
import json
import os
from pathlib import Path
import re
import shutil
import threading
import tempfile
import time
import urllib.parse
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo
from weekly_offers import WeeklyOffers
from chain_evidence import audit_chain, pending_directory

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'dist/data'
AGG='https://www.over.org.il/api/prices/'
APPEND='https://www.over.org.il/api/append/'
TODAY=datetime.datetime.now(datetime.timezone.utc).date()
EARLIEST=(TODAY-datetime.timedelta(days=29)).isoformat()
LOCAL_RUN=os.urandom(16).hex()
TABLES=('מחירים','כיסוי יומי','מוצרים')
MAX_WEEKLY_PASSES=7
def dump_json(path,value):
    temp=path.with_suffix('.tmp');temp.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n');temp.replace(path)
def read_json(file):return json.loads(file.read_text())

def _copy_export(response,stream,stop):
    received=0
    while not stop.is_set():
        block=response.read(256*1024)
        if not block:
            length=response.headers.get('Content-Length')
            if length is not None and received!=int(length):
                raise EOFError('Truncated export')
            return
        stream.write(block)
        received+=len(block)
    raise concurrent.futures.CancelledError(f'{stop.reason()} during transfer after {received} bytes')


def _digest(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream,'sha256').hexdigest()


def receipt_day():
    # Only the cache follows the scheduled Israel day. Source dates use the original window.
    return os.environ.get('PRICE_RANGE_CACHE_DAY') or str(TODAY)


def _metadata(chain,table):
    source=APPEND+chain['dataset_id']+'/download.csv?'+urllib.parse.urlencode({'current':'true','table':table})
    return {'run':os.environ.get('PRICE_RANGE_RUN_ID') or LOCAL_RUN,'date':receipt_day(),
            'chain':chain.get('chain'),'source':source}


def _validated(file,metadata):
    receipt=file.with_suffix('.verified')
    if not file.is_file() or not receipt.is_file():return False
    try:
        return read_json(receipt)=={**metadata,'sha256':_digest(file)}
    except (ValueError,OSError):
        return False


def _checkpoint(file,metadata,*,save=False):
    """Share only verified same-day inputs across trusted jobs. Never persist a stream."""
    directory=os.environ.get('PRICE_RANGE_CACHE')
    if not directory or 'sample' in metadata:return False
    stored=Path(directory)/file.name
    if stored==file:raise ValueError('Shared cache must be separate from temporary price files')
    identity={k:v for k,v in metadata.items() if k!='run'}
    receipt=stored.with_suffix('.verified')
    if stored.is_symlink() or receipt.is_symlink():raise ValueError('Unsafe receipt path')
    if save:
        stored.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(file,stored)
        dump_json(receipt,{**identity,'sha256':_digest(file)})
        return True
    if not _validated(stored,identity):return False
    shutil.copyfile(stored,file)
    digest=_digest(file)
    if read_json(receipt)!={**identity,'sha256':digest}:raise ValueError('Export changed during recovery')
    dump_json(file.with_suffix('.verified'),{**metadata,'sha256':digest})
    return True


class RetryAfterQueue(Exception):
    """Yield the worker to pending chains before the single permitted retry."""


def retry_seconds(value):
    text=value.strip()
    if re.fullmatch(r'[0-9]{1,10}',text):return int(text)
    try:
        date=parsedate_to_datetime(text)
        if date.tzinfo is not None:return max(0,math.ceil(date.timestamp()-time.time()))
    except (ValueError,TypeError,OverflowError,OSError):
        return None


class ExportStop(threading.Event):
    deadline=None
    defer_prices=False
    interval=0

    def __init__(self):
        super().__init__()
        self.start_lock=threading.Condition()
        self.pending_priority={}
        self.next_start=None
        self.pause_deadline=None
        self.paused=False
        self.pause_used=False
        self.retry_at=None
        self.fresh=set()
        self.resume_allowed=True
        self.gateway_lock=threading.Lock()
        self.gateway_failures=set()
        self.priority=set()

    def gateway_result(self, dataset, failed):
        with self.gateway_lock:
            if failed:
                self.gateway_failures.add(dataset)
            else:
                self.gateway_failures.clear()
            return self.defer_prices and len(self.gateway_failures)>=3

    def backoff(self, value, attempt):
        delay=retry_seconds(value)
        with self.start_lock:
            now=time.monotonic()
            slot=max(self.next_start or now,now+(delay or 0))
            if (not self.paused and not self.pause_used and not attempt and self.defer_prices
                    and delay is not None and delay<=60 and self.pause_deadline is not None
                    and slot<self.pause_deadline and (self.deadline is None or slot<self.deadline)
                    and not self.is_set()):
                self.pause_used=True
                self.retry_at=math.ceil(time.time()+delay)
                self.next_start=slot
                print('::warning::Weekly exports waiting after HTTP 503',delay,'seconds',flush=True)
                return True
            # Block new starts, but let other workers finish validating their open responses.
            self.next_start=slot
            if delay is None or delay>60:self.resume_allowed=False
            if delay is None or (self.paused and self.retry_at is None):
                self.retry_at=None
            else:
                self.retry_at=max(self.retry_at or 0, math.ceil(time.time()+delay))
            self.paused=True
            return False

    def priority_finished(self,dataset):
        # All tables can finish locally or fail before any worker requests a slot.
        with self.start_lock:
            if dataset in self.pending_priority:
                self.pending_priority[dataset]-=1
                if not self.pending_priority[dataset]:
                    del self.pending_priority[dataset]
                    self.start_lock.notify_all()

    def before_request(self, dataset):
        # One budget across workers, including retries. Cache hits never take a slot.
        while True:
            with self.start_lock:
                # Reserve starts, not whole transfers. Faster peers cannot jump the queue.
                self.start_lock.wait_for(lambda: not self.pending_priority or dataset in self.pending_priority
                                         or self.paused or self.is_set())
                now=time.monotonic()
                if self.is_set():
                    raise concurrent.futures.CancelledError(self.reason()+' before start')
                if self.paused:
                    raise concurrent.futures.CancelledError('Weekly exports paused after HTTP 503')
                if self.next_start is None or self.next_start<=now:
                    with self.gateway_lock:
                        if self.defer_prices and len(self.gateway_failures)>=3 and dataset in self.gateway_failures:
                            raise concurrent.futures.CancelledError('Repeated gateway failures across chains')
                    self.next_start=now+self.interval
                    if self.pending_priority.pop(dataset,None):
                        self.start_lock.notify_all()
                    return
                if self.deadline is not None and self.next_start>=self.deadline:
                    raise concurrent.futures.CancelledError('Deadline before start of next slot')
                wait=self.next_start-now
            # A busy peer can extend the shared delay while this worker waits.
            self.wait(wait)

    def reason(self):
        return 'Collection stopped' if super().is_set() else 'Deadline reached'

    def is_set(self):
        return super().is_set() or (self.deadline is not None and time.monotonic()>=self.deadline)


def download(chain,table,cache,sample_limit=0,stop=None,first_attempt=0):
    stop=stop or ExportStop()
    if not re.fullmatch(r'[a-zA-Z0-9_-]+',chain['dataset_id']):raise ValueError('Invalid dataset identifier')
    metadata=_metadata(chain,table)
    file=cache/(chain['dataset_id']+'-'+table+'.csv.gz')
    if _validated(file,metadata) or _checkpoint(file,metadata):return file
    if os.environ.get('PRICE_RANGE_VERIFIED_ONLY')=='1':
        raise concurrent.futures.CancelledError('No matching verified checkpoint')
    if sample_limit and table=='מחירים':
        file=cache/(chain['dataset_id']+'-מחירים.'+str(sample_limit)+'.sample.csv.gz')
        metadata['sample']=sample_limit
        if _validated(file,metadata):return file
    tmp=file.with_suffix('.part')
    for attempt in range(first_attempt,2):
        stop.before_request(chain['dataset_id'])
        if (cache/'.rate-limited').exists():
            raise concurrent.futures.CancelledError('Export paused after HTTP 429')
        started=time.monotonic()
        try:
            print('Starting export',chain.get('chain',chain['dataset_id']),table,'attempt',attempt+1,flush=True)
            req=urllib.request.Request(metadata['source'],headers={'Accept-Encoding':'gzip','User-Agent':'SiekhShuk shelf index/1.0'})
            with urllib.request.urlopen(req,timeout=70) as response, tmp.open('wb') as stream:
                if getattr(response,'status',200)!=200:raise ValueError('Incomplete HTTP export')
                if 'text/csv' not in response.headers.get('Content-Type',''):raise ValueError('Not a price CSV')
                if sample_limit and table=='מחירים':
                    source_body=gzip.GzipFile(fileobj=response) if response.headers.get('Content-Encoding')=='gzip' else response
                    with io.TextIOWrapper(source_body,encoding='utf-8-sig',newline='') as text, gzip.GzipFile(fileobj=stream,mode='wb') as packed:
                        with io.TextIOWrapper(packed,encoding='utf-8',newline='') as output:
                            csv.writer(output).writerows(itertools.islice(csv.reader(text),1+sample_limit))
                elif response.headers.get('Content-Encoding')=='gzip':_copy_export(response,stream,stop)
                else:
                    with gzip.GzipFile(fileobj=stream,mode='wb') as packed:_copy_export(response,packed,stop)
            with gzip.open(tmp,'rb') as check:
                header=next(csv.reader([check.readline(65536).decode('utf-8-sig')]),[])
                fields={'מחירים':{'sub_chain_id','store_id','item_code','item_price','item_status'},
                        'מוצרים':{'item_code'},'כיסוי יומי':{'sub_chain_id','store_id'}}
                if not header or not fields.get(table,set()).issubset(header):
                    raise ValueError('Invalid export header')
                if not check.read(65536).strip():
                    raise ValueError('Empty export')
                while check.read(1024*1024):pass
            tmp.replace(file)
            stop.gateway_result(chain['dataset_id'],False)
            dump_json(file.with_suffix('.verified'),{**metadata,'sha256':_digest(file)})
            _checkpoint(file,metadata,save=True)
            with stop.start_lock:
                stop.fresh.add(file)
            return file
        except (OSError,EOFError,IncompleteRead,ValueError,zlib.error) as err:
            reason=f'HTTP {err.code}' if isinstance(err,urllib.error.HTTPError) else type(err).__name__
            if isinstance(err,ValueError):reason+=' '+str(err)
            print('Export failed',chain.get('chain',chain['dataset_id']),table,reason,
                  'after',round(time.monotonic()-started),'seconds',flush=True)
            if isinstance(err,urllib.error.HTTPError):
                retry=(err.headers or {}).get('Retry-After')
                if err.code==503 and retry is not None:
                    if stop.backoff(retry,attempt):
                        raise RetryAfterQueue() from err
                    (cache/'.rate-limited').touch()
                    raise
                if err.code==429 or retry:
                    stop.set()
                    (cache/'.rate-limited').touch()
                    raise
                if err.code in (502,503) and stop.gateway_result(chain['dataset_id'],True):
                    raise
            if attempt==1 or (isinstance(err,urllib.error.HTTPError) and err.code<500):raise
            time.sleep(2)
            if stop.defer_prices and (table=='מחירים' or chain['dataset_id'] in stop.priority) and not isinstance(err,ValueError):
                raise RetryAfterQueue() from err
    raise RuntimeError('download failed')


def _completed_batches(*batches):
    # Retries run as workers free up. Snapshot their futures only after all first results.
    for batch in batches:
        for future in concurrent.futures.as_completed(batch):
            yield future,batch[future]


def verified_table_count(chain, cache):
    # Scheduling only. The downloader still validates every receipt at use time.
    dataset=chain['dataset_id']
    if not re.fullmatch(r'[a-zA-Z0-9_-]+',dataset):return 0
    directory=os.environ.get('PRICE_RANGE_CACHE')
    verified=0
    for table in TABLES:
        file=cache/(dataset+'-'+table+'.csv.gz')
        meta=_metadata(chain,table)
        if _validated(file,meta):
            verified+=1
        elif directory:
            stored=Path(directory)/file.name
            if not stored.is_symlink() and not stored.with_suffix('.verified').is_symlink():
                verified+=int(_validated(stored,{k:v for k,v in meta.items() if k!='run'}))
    return verified


def export_report(required, absent):
    chains={name:{'ready':[], 'missing':list(TABLES),
                  'errors':{t:'not_in_directory' for t in TABLES} if name in absent else {}}
            for name in sorted(required)}
    directory=os.environ.get('PRICE_DIAGNOSTICS')
    warned=False
    def save():
        nonlocal warned
        if directory:
            path=Path(directory)/'weekly-exports.json'
            try:
                path.parent.mkdir(exist_ok=True,parents=True)
                path.write_text(json.dumps({'date':str(TODAY),'chains':chains}),encoding='utf8')
            except OSError as error:
                if not warned:print('::warning::Export diagnostics unavailable',type(error).__name__,flush=True)
                warned=True
    save()
    return chains,save


def download_all(chains,cache,sample_limit,optional_deadline=None,*,interruptions=None):
    # The nightly guard requires every previously complete archive. Preserve
    # aggregation order for tie-breaking, and limit concurrent export requests.
    prior=DATA/'price-ranges.json'
    required=set(read_json(prior)['coverage']['fullChainArchives']) if prior.is_file() else set()
    if sample_limit:required=set()
    missing=required-{c['chain'] for c in chains}
    if missing:
        if interruptions is None:raise ValueError('Missing required networks: '+', '.join(sorted(missing)))
        interruptions.update(missing)
    if (cache/'.rate-limited').exists():raise ValueError('Export paused after HTTP 429')
    stop=ExportStop()
    if interruptions is not None and optional_deadline is not None:
        # At most four new export starts per minute in the weekly job.
        stop.interval=16
        stop.pause_deadline=optional_deadline
    # Reserve parsing time on the last attempt even if a mandatory download stalls.
    deadline=os.environ.get('PRICE_RANGE_FINAL_SECONDS')
    if deadline:stop.deadline=time.monotonic()+int(deadline)
    if stop.pause_deadline is not None:
        stop.deadline=min(optional_deadline,stop.deadline if stop.deadline is not None else optional_deadline)
    for attempt in range(MAX_WEEKLY_PASSES):
        ready=_download_pass(chains,cache,sample_limit,optional_deadline,interruptions,required,missing,stop)
        if (not interruptions or missing or not stop.paused or not stop.retry_at or not stop.resume_allowed
                or not stop.fresh or stop.is_set() or optional_deadline is None or attempt+1>=MAX_WEEKLY_PASSES
                or not os.environ.get('PRICE_RANGE_RUN_ID') or os.environ.get('PRICE_RANGE_VERIFIED_ONLY')=='1'):
            break
        # All workers have drained. Preserve the shared slot and the longest valid provider delay.
        stop.next_start=max(stop.next_start,time.monotonic()+max(0,stop.retry_at-time.time()))
        if stop.next_start>=stop.deadline:break
        print('Resuming weekly exports after verified progress',len(stop.fresh),'new files, pass',attempt+2,flush=True)
        (cache/'.rate-limited').unlink()
        interruptions.clear()
        stop.fresh.clear()
        stop.paused=stop.pause_used=False
        stop.retry_at=None
    if interruptions and stop.paused and stop.retry_at and not stop.is_set() and not missing and stop.pause_deadline is not None:
        marker={'retryNotBefore':stop.retry_at}
        if stop.fresh or not ready:marker['newVerifiedExports']=len(stop.fresh)
        dump_json(cache/'weekly-retry.json',marker)
    if interruptions and not ready:
        raise ValueError('No complete chain exports')
    return ready


def _download_pass(chains,cache,sample_limit,optional_deadline,interruptions,required,missing,stop):
    progress,save_progress=export_report(required,missing)
    completed=collections.Counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        for mandatory in (True,False):
            if not mandatory:
                if interruptions:break
                stop.deadline=optional_deadline
                if stop.is_set():
                    print('Optional export budget exhausted',flush=True)
                    break
            networks=[c for c in chains if (c['chain'] in required)==mandatory]
            stop.defer_prices=mandatory and interruptions is not None and not sample_limit
            if mandatory:
                def size(c):
                    return c['stores'] if type(c.get('stores')) is int else 0
                networks.sort(key=size,reverse=True)
                if stop.defer_prices:
                    counts={c['dataset_id']:verified_table_count(c,cache) for c in networks}
                    stop.priority={dataset for dataset,count in counts.items() if count>=2}
                    stop.pending_priority=dict.fromkeys(stop.priority,len(TABLES))
                    # A cached large chain must not take the first uncached stream's slot.
                    untouched=[c for c in networks if not counts[c['dataset_id']]]
                    if untouched:
                        networks=[c for c in networks if counts[c['dataset_id']]]+untouched[:1]+sorted(untouched[1:],key=size)
                    # A private part file is only a scheduling hint, never input.
                    networks.sort(key=lambda c:(cache/(c['dataset_id']+'-מחירים.csv.part')).is_file())
                    networks.sort(key=lambda c:-counts[c['dataset_id']])
            work=[(c,t) for c in networks for t in TABLES]
            futures={}
            for chain,table in work:
                future=pool.submit(download,chain,table,cache,sample_limit,stop)
                futures[future]=(chain,table)
                if stop.defer_prices and chain['dataset_id'] in stop.priority:
                    future.add_done_callback(lambda _,dataset=chain['dataset_id']:stop.priority_finished(dataset))
            retries={}
            for f,(c,t) in _completed_batches(futures,retries):
                try:
                    file=f.result()
                    print('Ready',c['chain'],t,file.stat().st_size,flush=True)
                    completed[c['chain']]+=1
                    if mandatory:
                        progress[c['chain']]['ready'].append(t)
                        progress[c['chain']]['missing'].remove(t)
                except RetryAfterQueue:
                    print('Retry queued behind remaining exports',c['chain'],t,flush=True)
                    retries[pool.submit(download,c,t,cache,sample_limit,stop,1)]=(c,t)
                except Exception as err:
                    print('Unavailable',c['chain'],t,type(err).__name__,str(err),flush=True)
                    if mandatory:
                        reason=type(err).__name__
                        if isinstance(err,urllib.error.HTTPError):reason='HTTP '+str(err.code)
                        elif isinstance(err,concurrent.futures.CancelledError):reason=str(err)
                        progress[c['chain']]['errors'][t]=reason
                        interrupted=isinstance(err,(TimeoutError,ConnectionError,IncompleteRead,EOFError,gzip.BadGzipFile,
                                                    zlib.error,urllib.error.URLError,concurrent.futures.CancelledError))
                        if interruptions is not None and interrupted:
                            if not (isinstance(err,concurrent.futures.CancelledError) or
                                    isinstance(err,urllib.error.HTTPError) and err.code==503 and
                                    (err.headers or {}).get('Retry-After') is not None):
                                stop.resume_allowed=False
                            interruptions.add(c['chain'])
                            continue
                        # This candidate cannot pass the completeness gate.
                        stop.set()
                        for pending in itertools.chain(futures,retries):pending.cancel()
                        raise ValueError(f"Missing required export {c['chain']} {t}") from err
                finally:
                    if mandatory:save_progress()
    return {chain for chain,count in completed.items() if count==3}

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


def archived_chain(chain,cache,allowed,stores,sample_limit=0,online_download=False):
    names=['מוצרים','כיסוי יומי','מחירים']
    files=[cache/(chain['dataset_id']+'-'+name+'.csv.gz') for name in names]
    partial=not files[2].is_file() or (online_download and sample_limit and not _validated(files[2],_metadata(chain,'מחירים')))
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
    dates={}
    for r in rows(files[1]):
        pair=r['sub_chain_id'],r['store_id']
        date=valid_date(r.get('price_file_time')) or valid_date(r.get('snapshot_date'))
        if r.get('price_file') and date and date>dates.get(pair,''):dates[pair]=date
    branch_prices={}
    foundRows=0
    zero_status_rows=0
    zero_pairs={} if not partial and os.environ.get('PRICE_DIAGNOSTICS') else None
    observed=0
    for r in (sampled_rows(files[2],sample_limit) if partial else rows(files[2])):
        observed+=1
        if None in r or any(val is None for val in r.values()):continue
        code=r['item_code'].lstrip('0')
        if code not in products or r.get('last_seen_date'):continue
        pair=r['sub_chain_id'],r['store_id']
        if pair not in dates or pair not in stores:continue
        foundRows+=1
        zero=str(r['item_status']).strip()=='0'
        if zero:
            zero_status_rows+=1
            if zero_pairs is not None:zero_pairs.setdefault(pair,set()).add(code)
        per=branch_prices.setdefault(pair,{})
        price=None if zero else parse_cents(r['item_price'])
        if code in per and per[code]!=price:price=None
        per[code]=price
    if not partial:audit_chain(chain['chain'],stores,dates,branch_prices,zero_status_rows,EARLIEST,str(TODAY),
                               zero_pairs=zero_pairs)
    if not foundRows and products and stores:print('No qualifying shelf rows',chain['chain'],flush=True)
    if not observed:return None
    return ({stores[p]:(dates[p],v) for p,v in branch_prices.items()},partial,observed)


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
        amount=parse_cents(item.findtext('ItemPrice')) if item.findtext('bIsWeighted')=='0' and item.findtext('ItemType')=='1' and (item.findtext('ItemStatus') or '').strip()!='0' else None
        if code in values and values[code]!=amount:amount=None
        values[code]=amount
    return {k:v for k,v in values.items() if v},date

def catalog_scope():
    """Report only exclusions from the weekly lookup set, independent of price availability."""
    catalog=read_json(DATA/'assortment.json')
    allowed={r[0].lstrip('0') for r in catalog['rows']}
    allowed.update(p['id'].lstrip('0') for p in read_json(DATA/'catalog.json')['products'])
    audit=os.environ.get('PRICE_DIAGNOSTICS')
    if audit:
        skipped=[]
        for row,stamp,state in catalog.get('preserved',[]):
            if state=='missing' and row[0].lstrip('0') not in allowed:
                skipped.append({'code':row[0],'name':row[1],'brand':row[2],'size':row[3],
                                'preservedAsOf':stamp,'reason':'missing_from_active_catalog'})
        Path(audit).mkdir(parents=True,exist_ok=True)
        dump_json(Path(audit)/'catalog-price-ranges-skipped.json',{
            'scope':'weekly_catalog_eligibility','catalogDate':catalog['updated'],
            'eligibleCount':len(allowed),'skippedCount':len(skipped),'rows':skipped})
        print(f'Weekly lookup includes {len(allowed)} codes. See catalog-price-ranges-skipped.json for {len(skipped)} preserved exclusions.',flush=True)
    return allowed


def aggregate(chains,cache,sample_limit,offline,completed=None,*,allowed=None,interruptions=None):
    directory=read_json(DATA/'branches.json')
    store_ids=[s['id'] for s in directory['stores'] if s['status']=='physical']
    blocked=json.loads(os.environ.get('PRICE_BLOCKED_STORES','[]'))
    if not isinstance(blocked,list) or not all(isinstance(s,str) and s for s in blocked):
        raise ValueError('Invalid blocked store IDs')
    blocked=set(blocked)
    store_idx={s:i for i,s in enumerate(store_ids)}
    if allowed is None:allowed=catalog_scope()
    core=read_json(DATA/'branch-prices.json'); books=read_json(ROOT/'server/retailer-pricebooks.json')
    weekly=WeeklyOffers(directory,read_json(DATA/'assortment.json'),read_json(DATA/'catalog.json'),
                        core,books,blocked,allowed)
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
    done=[];sampled={};store_count=set();withdrawals={}
    for i,chain in enumerate(chains):
        if interruptions and chain['chain'] not in completed:continue
        branches={tuple(s.split('|')[1:]):s for s in store_ids if s.split('|')[0]==chain['chain']}
        # A failed optional export may leave old files in a caller-supplied cache.
        result=None
        if completed is None or chain['chain'] in completed:
            result=archived_chain(chain,cache,allowed,branches,sample_limit,completed is not None)
        source,partial,observed=result or (None,False,0)
        if partial:sampled[chain['chain']]=observed
        elif source is not None:done.append(chain['chain'])
        for sid in branches.values():
            if source is not None and not partial and sid in source:
                date,prices=source[sid]
                if EARLIEST<=date<=str(TODAY) and valid_date(date)==date:
                    exact=weekly.record(sid,prices,date)
                    # Check the full branch export before ranking or truncating local offers.
                    withdrawn=withdrawn_core(core,sid,prices,date)
                    if withdrawn:withdrawals[sid]=withdrawn
                    if interruptions:
                        for code,amount in exact.items():add(code,amount,date,sid,1<<i)
            if interruptions:continue
            observations={}
            # Dated product fallback for branches without a complete available chain archive.
            # A complete archive, when available, supersedes older national observations.
            if source is None or partial:
                a=core['stores'].get(sid,[])
                for j in range(0,len(a),3):
                    observations[core['codes'][a[j]].lstrip('0')]=(a[j+1],core['dates'][a[j+2]])
            if source is not None and sid in source:
                date,prices=source[sid]
                for code,amount in prices.items():
                    prev=observations.get(code)
                    if amount is None or not prev or date>prev[1]:observations[code]=(amount,date)
                    elif date==prev[1] and amount!=prev[0]:observations[code]=(None,date)
            book=books['stores'].get(sid)
            if book:
                for code,cutoff in book.get('withheld',{}).items():
                    if code in observations and observations[code][1]<=cutoff:
                        del observations[code]
                items=book['prices']
                for j in range(0,len(items),2):
                    code=books['codes'][items[j]];amount=items[j+1]
                    if code not in allowed:continue
                    prior=observations.get(code); date=book['asOf']
                    if not prior or date>prior[1]:observations[code]=(amount,date)
                    elif date==prior[1] and amount!=prior[0]:observations[code]=(None,date)
            if sid not in blocked:
                for code,(amount,date) in observations.items():
                    if amount and EARLIEST<=date<=str(TODAY):add(code,amount,date,sid,1<<i);store_count.add(sid)
            for code,o in produce.get(sid,{}).items():
                if valid_date(o.get('date')) and o['date']>=EARLIEST and o.get('sourceUrl') and o.get('code') and isinstance(o.get('agorot'),int) and o['agorot']>0:
                    add(code,o['agorot'],o['date'],sid,1<<i,str(o['code']));store_count.add(sid)
    physical_count=sum(not k.startswith('produce:') for k in sample)
    quotes,online_date=({},'') if interruptions else online_quotes(cache,allowed-set(sample),offline)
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
             'sampledRowsByChain':sampled,'freshnessDays':30,'firstEligibleDate':EARLIEST,'physicalFeeds':len(chains),'physicalPackageRanges':physical_count,'onlineOnlyPrices':len(quotes),'generatedOn':str(TODAY)}
    result={'onlineStoreId':ONLINE_ID,'onlineSourceUrl':ONLINE_SOURCE,'dates':dates,'stores':store_ids,'rows':data,'coverage':summary}
    if weekly.choices:result['weeklyOffers']=weekly.pack(result)
    if withdrawals:result['withdrawals']=withdrawals
    if interruptions:
        result['interruptedChains']=sorted(interruptions)
        dump_json(cache/'weekly-candidate.json',result)
    else:
        dump_json(DATA/'price-ranges.json',result)
    print('Index',summary,flush=True)


def withdrawn_core(core,sid,prices,stamp):
    packed=core['stores'].get(sid,[])
    result={}
    for i in range(0,len(packed),3):
        code=core['codes'][packed[i]].lstrip('0')
        if not prices.get(code) and stamp>=core['dates'][packed[i+2]]:
            result[code]=stamp
    return result


def chain_directory(cache):
    file=cache/'directory.json'
    metadata={'date':receipt_day(),'source':AGG+'chains'}
    if os.environ.get('PRICE_RANGE_VERIFIED_ONLY')=='1':
        if not _checkpoint(file,metadata):
            raise ValueError('Missing verified same-day directory')
        return read_json(file)
    for attempt in range(2):
        try:
            with urllib.request.urlopen(AGG+'chains',timeout=90 if attempt else 20) as response:
                if getattr(response,'status',200)!=200:raise ValueError('Incomplete chain directory')
                data=json.load(response)
            if isinstance(data,dict) and data.get('chains') and os.environ.get('PRICE_RANGE_CACHE'):
                dump_json(file,data)
                _checkpoint(file,metadata,save=True)
            return data
        except (OSError,IncompleteRead) as error:
            pause=0 if attempt else 2
            if isinstance(error,urllib.error.HTTPError):
                if error.code==429:(cache/'.rate-limited').touch()
                if error.code<500:raise
                after=(error.headers or {}).get("Retry-After","0")
                if not re.fullmatch(r"[0-9]{1,3}",after) or int(after)>60:raise
                pause=max(pause,int(after))
            if pause:
                time.sleep(pause)
            if attempt:
                if _checkpoint(file,metadata):
                    print('Resuming with verified same-day chain directory',flush=True)
                    return read_json(file)
                report=DATA/'price-refresh-status.json'
                if report.is_file():
                    daily=pending_directory(read_json(report),str(TODAY))
                    if daily:
                        print('Using public chain identifiers verified in this run’s daily stage',flush=True)
                        return daily
                raise


def main():
    budget=os.environ.get('PRICE_RANGE_OPTIONAL_SECONDS')
    deadline=time.monotonic()+int(budget) if budget else None
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache',type=Path,default=Path(tempfile.gettempdir())/('sal-range-'+str(TODAY)))
    parser.add_argument('--chains-json',type=Path)
    parser.add_argument('--offline',action='store_true')
    parser.add_argument('--sample-rows',type=int,default=0,help='Bound the number of complete price records downloaded for each uncached chain. Sourced sample sizes are recorded.')
    args=parser.parse_args();args.cache.mkdir(parents=True,exist_ok=True)
    if os.environ.get('PRICE_RANGE_CACHE_DAY') and receipt_day()!=str(datetime.datetime.now(ZoneInfo('Asia/Jerusalem')).date()):
        parser.error('Weekly cache day must match the current Israel date')
    verified_only=os.environ.get('PRICE_RANGE_VERIFIED_ONLY')=='1'
    if verified_only and (args.offline or args.chains_json or args.sample_rows or not os.environ.get('PRICE_RANGE_RUN_ID')):
        parser.error('Receipt recovery requires the nightly collector and its verified directory')
    allowed=catalog_scope()
    if not args.offline and (args.cache/'.rate-limited').exists():raise ValueError('Export paused after HTTP 429')
    source=read_json(args.chains_json) if args.chains_json else chain_directory(args.cache)
    physical=read_json(DATA/'branches.json')['coverage']['byChain']
    chains=[c for c in source['chains'] if physical.get(c['chain'],{}).get('physical')]
    # Start with networks carrying the broadest assortment.
    priorities={'cerberus:ramilevi':0,'laib:victory':1,'shufersal:shufersal':2,'carrefour:carrefour':3,'cerberus:tivtaam':4}
    chains.sort(key=lambda c:priorities.get(c['chain'],5))
    if args.sample_rows<0:parser.error('--sample-rows must be nonnegative')
    if len({c['chain'] for c in chains})!=len(chains) or len({c['dataset_id'] for c in chains})!=len(chains):
        raise ValueError('Ambiguous chain exports')
    interrupted=set() if os.environ.get('PRICE_RANGE_RUN_ID') and not args.sample_rows else None
    completed=None if args.offline else download_all(chains,args.cache,args.sample_rows,deadline,interruptions=interrupted)
    # A complete national rebuild also needs the online feed. This mode is for branch recovery.
    if verified_only and not interrupted:
        raise ValueError('Use a full refresh for the complete national index')
    aggregate(chains,args.cache,args.sample_rows,args.offline or verified_only,completed,allowed=allowed,interruptions=interrupted)

if __name__=='__main__':main()
