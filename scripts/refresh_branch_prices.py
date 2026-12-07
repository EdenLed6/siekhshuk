"""Save exact published observations for the core shopping list across every feed branch."""
from collections import Counter
import datetime
from decimal import Decimal, InvalidOperation
import hashlib
import json
from pathlib import Path
import re
import time
import urllib.parse
import urllib.request
import urllib.error
import tempfile

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'dist/data'
TODAY=str(datetime.datetime.now(datetime.timezone.utc).date())
CACHE=Path(tempfile.gettempdir())/('sal-national-prices-'+TODAY)
CACHE.mkdir(exist_ok=True)
TABLE='https://www.over.org.il/api/prices/table/prices_market'
codes=[p['id'] for p in json.loads((DATA/'catalog.json').read_text())['products']]
branches={s['id']:s for s in json.loads((DATA/'branches.json').read_text())['stores'] if s['status']=='physical'}
dates=[]
observations={}
# Keep requests below the documented 60/minute limit and stop this collector on 429.
# A subsequent scheduled run may retry; do not immediately repeat a rejected request.
next_request=0.0

def fetch_page(url):
    global next_request
    wait=next_request-time.monotonic()
    if wait>0:time.sleep(wait)
    next_request=time.monotonic()+2.1
    with urllib.request.urlopen(url,timeout=35) as response:
        return response.read()


def responses(code):
    rows=[]
    while True:
        params={'item_code':code,'columns':'chain,sub_chain_id,store_id,item_code_bare,item_price,is_weighted,item_status,is_current,as_of,city_code','current':'true','order':'chain,sub_chain_id,store_id,item_code_bare','limit':'1000','offset':str(len(rows))}
        url=TABLE+'?'+urllib.parse.urlencode(params);file=CACHE/(hashlib.sha256(url.encode()).hexdigest()+'.json')
        for trial in range(3):
            try:
                if not file.exists():
                    data=fetch_page(url);payload=json.loads(data)
                    if not isinstance(payload.get('rows'),list):raise ValueError('Malformed price feed')
                    file.write_bytes(data)
                page=json.loads(file.read_bytes())
                break
            except urllib.error.HTTPError as error:
                if error.code==429 or trial==2:raise
                if error.code not in {502,503,504}:raise
                time.sleep(3*(trial+1))
            except (ValueError,OSError):
                if trial==2: raise
                time.sleep(trial+1)
        rows.extend(page['rows'])
        if not page['has_more']:return rows
        if not page['rows']:raise ValueError('Unverified pagination')


def batch(code):
    prices={};invalid=set()
    for row in responses(code):
        key='|'.join(str(row[k]) for k in ('chain','sub_chain_id','store_id'))
        if key not in branches or str(row['item_code_bare']).lstrip('0')!=code.lstrip('0'):continue
        if row['is_current'] is not True or str(row['is_weighted'])!='0' or str(row['item_status'])=='0':continue
        b=branches[key]
        if b['cityCode'] and row.get('city_code') and str(b['cityCode'])!=str(row['city_code']):continue
        date=row['as_of']
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',str(date)):continue
        try:cost=Decimal(str(row['item_price']))*100
        except InvalidOperation:continue
        if not cost.is_finite() or cost<=0 or cost!=int(cost):continue
        amount=int(cost)
        if key in prices and prices[key][0]!=amount: invalid.add(key)
        if key not in prices or date<prices[key][1]: prices[key]=(amount,date)
    for k in invalid:prices.pop(k,None)
    return code,prices


for code in codes:
    code,rows=batch(code)
    for k,(price,date) in rows.items():
        if date not in dates:dates.append(date)
        observations.setdefault(k,[]).extend((codes.index(code),price,dates.index(date)))
    print(code,len(rows),flush=True)

output={'asOf':TODAY,'sourceUrl':TABLE,'codes':codes,'dates':dates,'stores':observations}
if not observations:raise ValueError('No confirmed item prices')
dest=DATA/'branch-prices.json';temp=dest.with_suffix('.tmp')
temp.write_text(json.dumps(output,ensure_ascii=False,separators=(',',':'))+'\n');temp.replace(dest)
print('stores:',len(observations),'prices:',sum(len(s)//3 for s in observations.values()),'dates:',sorted(dates))
