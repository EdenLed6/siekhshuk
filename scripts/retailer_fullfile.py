"""Pure helpers for the official Shufersal full-file collector; no network."""
from collections import Counter
from datetime import datetime
from decimal import Decimal, InvalidOperation
import re
from urllib.parse import urljoin, urlsplit

def canonical(code):
    if not re.fullmatch(r'\d{7,8}|\d{11,14}',code or ''):return None
    if not code.isascii():return None
    if len(code) in (7,11):code='0'+code
    if (not code.strip('0') or (len(code)>=12 and 20<=int(code.zfill(14)[1:3])<=29) or
        sum(int(c)*(3 if i%2 else 1) for i,c in enumerate(reversed(code)))%10):return None
    return code.lstrip('0')

def latest_file(links, number, directory, valid_branches):
    """Do not trust the HTML ordering or select a different sub-chain silently."""
    candidates={}
    for href in links:
        url=urljoin(directory,href)
        parts=urlsplit(url)
        if parts.scheme!='https' or not parts.hostname or parts.username or parts.password:continue
        file=parts.path.rsplit('/',1)[-1]
        m=re.fullmatch(r'PriceFull7290027600007-(\d+)-(\d+)-(\d{8})-?(\d{4}|\d{6})\.gz',file,re.I)
        if not m or str(int(m[2]))!=number:continue
        sid='shufersal:shufersal|'+str(int(m[1]))+'|'+number
        if sid not in valid_branches:continue
        try:stamp=datetime.strptime(m[3]+m[4].ljust(6,'0'),'%Y%m%d%H%M%S')
        except ValueError:continue
        candidates[(sid,stamp,file,url)]=None
    if not candidates:raise ValueError('Missing verified physical branch file '+number)
    if len({k[0] for k in candidates})!=1:raise ValueError('Ambiguous retailer sub-chain identity')
    newest=max(k[1] for k in candidates)
    matches=[k for k in candidates if k[1]==newest]
    if len(matches)!=1:raise ValueError('Ambiguous newest retailer publication')
    sid,stamp,file,url=matches[0]
    return sid,stamp,file,url

def parse_full_prices(root, previous_codes):
    prices={};blocked=set();seen=set();reasons={};raw_rows=0
    def mark(code,reason):
        blocked.add(code)
        if code in previous_codes:reasons.setdefault(code,set()).add(reason)
    for item in root.iter('Item'):
        raw_rows+=1
        raw=item.findtext('ItemCode')
        code=canonical(raw)
        if not code:
            # A malformed representation of a known barcode is diagnostic,
            # not an accepted price.
            if isinstance(raw,str) and raw.strip().isascii() and raw.strip().isdigit():
                candidate=raw.strip().lstrip('0')
                if candidate in previous_codes:reasons.setdefault(candidate,set()).add('unparseable_code')
            continue
        seen.add(code)
        if item.findtext('bIsWeighted')!='0':
            mark(code,'weighted_or_unknown_unit');continue
        if item.findtext('ItemStatus')=='0':
            mark(code,'explicitly_inactive');continue
        try:price=Decimal(item.findtext('ItemPrice'))*100
        except (InvalidOperation,TypeError):
            mark(code,'invalid_price');continue
        if not price.is_finite() or price!=int(price) or price<=0:
            mark(code,'invalid_price');continue
        if code in prices and prices[code]!=int(price):mark(code,'conflicting_prices')
        prices[code]=int(price)
    for code in blocked:prices.pop(code,None)
    missing=sorted(previous_codes-prices.keys())
    def flags(code):
        return sorted(reasons.get(code,{'absent_or_unparseable'}))
    counts=Counter((f[0] if len(f)==1 else 'multiple_reasons') for f in map(flags,missing))
    report={'rawRows':raw_rows,'previous':len(previous_codes),'candidate':len(prices),'missing':len(missing),
            'added':len(prices.keys()-previous_codes),'missingReasons':dict(counts),
            'missingIdentities':[{'code':code,'reasons':flags(code)} for code in missing[:1000]],
            'missingIdentitiesTruncated':len(missing)>1000}
    return prices,report
