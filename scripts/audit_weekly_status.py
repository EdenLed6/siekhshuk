"""Audit saved weekly source status values against same-date exact snapshots.
No network, status remapping, or publication; memory bounded by snapshot facts,
catalog codes and per-branch counters, not by the number of weekly rows.
"""
import argparse
import collections
import csv
import datetime
from decimal import Decimal, InvalidOperation
import functools
import gzip
import hashlib
import json
from pathlib import Path
import re
import zipfile

@functools.lru_cache(maxsize=200000)
def code(v):
    if not isinstance(v,str) or not re.fullmatch(r'[0-9]{8,14}',v) or not v.strip('0'):
        return None
    d=v.zfill(14)
    return v.lstrip('0') if (10-sum(int(c)*(3 if i%2==0 else 1) for i,c in enumerate(d[:13]))%10)%10==int(d[13]) else None

def cents(v):
    try:
        p=Decimal(v)*100
        return int(p) if p.is_finite() and 0<p<=9007199254740991 and p==p.to_integral_value() else None
    except (InvalidOperation,TypeError,ValueError):
        return None

def load(z,n): return json.loads(z.read(n))
def rows(z,n):
    with z.open(n) as f,gzip.open(f,'rt',encoding='utf-8-sig',newline='') as t:
        for row in csv.DictReader(t):
            if None in row or any(v is None for v in row.values()):
                raise ValueError('Malformed CSV record')
            yield row

def audit(w,s):
    manifest=load(w,'manifest.json')
    day=manifest['generatedOn']
    if datetime.date.fromisoformat(day).isoformat()!=day: raise ValueError('Invalid generation date')
    allowed={str(x[0]).lstrip('0') for x in load(s,'dist/data/assortment.json')['rows']}
    reg=load(s,'dist/data/catalog.json')
    allowed.update(x['id'].lstrip('0') for x in reg['products'])
    nat=load(s,'dist/data/branch-prices.json')
    physical={x['id'] for x in load(s,'dist/data/branches.json')['stores'] if x['status']=='physical'}
    facts=collections.defaultdict(set)
    for sid,a in nat['stores'].items():
        if sid in physical:
            if len(a)%3: raise ValueError('Incomplete national row')
            for i in range(0,len(a),3):
                facts[(sid,code(nat['codes'][a[i]]),nat['dates'][a[i+2]])].add(a[i+1])
    for x in reg['stores']:
        sid=x['id'].replace('/','|')
        if sid in physical:
            for c,p in x['prices'].items(): facts[(sid,code(c),x['asOf'])].add(p)
    report=[]
    for rec in manifest['chains']:
        if rec['status']!='captured': continue
        files={}
        for f in rec['files']:
            name=f['name']
            if Path(name).name!=name: raise ValueError('Invalid evidence path')
            with w.open(name) as stream:
                h=hashlib.sha256()
                for chunk in iter(lambda:stream.read(1024*1024),b''): h.update(chunk)
                if h.hexdigest()!=f['sha256']: raise ValueError('Evidence hash mismatch')
            for k in ('מוצרים','כיסוי יומי','מחירים'):
                if name.endswith('-'+k+'.csv.gz'):
                    if k in files: raise ValueError('Duplicate table')
                    files[k]=name
        if len(files)!=3: raise ValueError('Incomplete trio')
        products=set();bad=set()
        for x in rows(w,files['מוצרים']):
            c=code(x['item_code'])
            if c in allowed and not x.get('last_seen_date'):
                (products if x['item_type']=='1' and x['is_weighted']=='0' else bad).add(c)
        products-=bad
        dates={};chain=rec['chain']
        for x in rows(w,files['כיסוי יומי']):
            sid='|'.join((chain,x['sub_chain_id'],x['store_id']));d=x['price_file_time'][:10]
            if sid in physical and x['price_file'] and d:
                if datetime.date.fromisoformat(d).isoformat()!=d or d>day: raise ValueError('Invalid publication date')
                if sid in dates and d==dates[sid][0] and x['price_file']!=dates[sid][1]: raise ValueError('Ambiguous publication')
                if sid not in dates or d>dates[sid][0]: dates[sid]=(d,x['price_file'])
        counts=collections.defaultdict(collections.Counter);branches=collections.Counter();matched=set()
        for x in rows(w,files['מחירים']):
            c=code(x['item_code']);sid='|'.join((chain,x['sub_chain_id'],x['store_id']))
            if c not in products or sid not in physical or x.get('last_seen_date'): continue
            if sid not in dates: raise ValueError('Qualifying row lacks publication')
            branches[sid]+=1
            v=x['item_status'].strip();v=v if v in ('0','1') else 'blank' if not v else 'other'
            a=counts[v];a['rows']+=1;p=cents(x['item_price'])
            if p is None: a['invalidAmount']+=1;continue
            k=(sid,c,dates[sid][0]);f=facts.get(k)
            if not f: continue
            matched.add(k);a['overlapRows']+=1
            a['samePrice' if len(f)==1 and p in f else 'differentPrice' if len(f)==1 else 'conflictingSnapshot']+=1
        report.append({'chain':chain,'branches':len(branches),'maxBranchRows':max(branches.values(),default=0),
                       'matchedDistinct':len(matched),'statuses':{k:dict(v) for k,v in counts.items()}})
    return {'asOf':day,'chains':report,'approved':False}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('weekly',type=Path);p.add_argument('snapshot',type=Path);a=p.parse_args()
    with zipfile.ZipFile(a.weekly) as w,zipfile.ZipFile(a.snapshot) as s:
        print(json.dumps(audit(w,s),ensure_ascii=False,indent=2))

if __name__=='__main__':main()
