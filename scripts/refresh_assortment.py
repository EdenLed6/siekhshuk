"""Build a compact browse index from actual retailer publications, excluding weighed/private item IDs."""
import argparse
import csv
import gzip
import hashlib
import html
import json
import re
import tempfile
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
SHUF = 'https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=413'
TABLE = 'https://www.over.org.il/api/prices/table/prices_products'
CATEGORIES = json.loads((ROOT/'server/departments.json').read_text())
PATTERNS=[(name,re.compile(expr)) for name,expr in CATEGORIES]
def request(url):
    for attempt in range(3):
        try:
            with urlopen(Request(url,headers={'User-Agent':'SiekhShuk/1.0 (grocery catalog)'}),timeout=30) as r:
                return r.read()
        except OSError:
            if attempt==2: raise
            time.sleep(1+2*attempt)
def cached(url, cache):
    dest=cache/(hashlib.sha256(url.encode()).hexdigest()+'.json')
    if not dest.exists():
        data=request(url)
        payload=json.loads(data)
        if not isinstance(payload.get('rows'),list): raise ValueError('Missing price-product records')
        dest.write_bytes(data)
    return json.loads(dest.read_bytes())
def valid_gtin(code):
    s=str(code or '').strip()
    if not s.isascii() or not s.isdigit(): return ''
    if len(s) in (7,11): s='0'+s
    if not s.strip('0') or len(s) not in (8,12,13,14): return ''
    if sum(int(x)*(3 if i%2 else 1) for i,x in enumerate(reversed(s)))%10:return ''
    if len(s)>=12 and s.zfill(14)[1:3] in {str(v) for v in range(20,30)}: return ''
    return s
def clean(s):
    return re.sub(r'[\x00-\x1f\s]+',' ',str(s or '')).strip()
def product(code,name,desc,brand,qty,unit):
    code=valid_gtin(code)
    name,desc=clean(name),clean(desc)
    if not name or not code: return None
    if desc.startswith(name) and len(desc)>len(name)+2: name=desc
    brand=clean(brand)
    if not any(ch.isalnum() for ch in brand) or brand in {'0','לא ידוע','ללא','לא רלוונטי','ללא יצרן'}: brand=''
    qty=clean(qty)
    if re.fullmatch(r'\d+(\.0+)?',qty): qty=str(int(float(qty)))
    unit=clean(unit)
    size=qty+' '+unit if qty and qty!='0' and unit and unit!='0' else ''
    try:
        if float(qty)>50 and unit in {'ליטר','קילוגרם','ק"ג','ק״ג'}: size=''
    except ValueError:
        size=''
    if not size:
        match=re.search(r'(\d+(?:[.,]\d+)?)\s*(ליטר|מ["״]ל|ק["״]ג|גרם)(?![א-ת])',name)
        if match: size=' '.join(match.groups())
    category=next((cat for cat,pat in PATTERNS if pat.search(name)), 'מוצרים נוספים')
    return [code,name,brand,size,category]
def shufersal(xml_path):
    if xml_path: xml=xml_path.read_bytes()
    else:
        page=request(SHUF).decode()
        link=next(html.unescape(s) for s in re.findall(r'href="([^"]+)',page) if 'pricesprodpublic.blob.core.windows.net/pricefull/' in s)
        xml=gzip.decompress(request(link))
    rows=[]
    for item in ElementTree.fromstring(xml).findall('.//Item'):
        v=lambda key:item.findtext(key) or ''
        if v('ItemType')!='1' or v('bIsWeighted')!='0' or v('ItemStatus')=='0':continue
        if float(v('ItemPrice') or 0)<=0:continue
        p=product(v('ItemCode'),v('ItemName'),v('ManufactureItemDescription'),v('ManufactureName'),v('Quantity'),v('UnitQty'))
        if p: rows.append(p)
    return rows
def chain_rows(chain,cache):
    offset=0
    items=[]
    while True:
        url=TABLE+'?'+urlencode(dict(chain=chain,current='true',columns='item_code,item_name,manufacturer_name,manufacturer_item_description,item_type,quantity,unit_qty,is_weighted',order='item_code',limit='1000',offset=str(offset),item_type='1',is_weighted='0'))
        data=cached(url,cache)
        for row in data['rows']:
            if str(row['item_type'])!='1' or str(row['is_weighted'])!='0':continue
            p=product(row['item_code'],row['item_name'],row['manufacturer_item_description'],row['manufacturer_name'],row['quantity'],row['unit_qty'])
            if p:items.append(p)
        if not data['has_more']:break
        if not data['rows']:raise ValueError('Incomplete pagination')
        offset+=len(data['rows'])
    return items
def catalog_index(rows):
    index = {}
    for row in rows:
        if (not isinstance(row, list) or len(row) != 5 or not all(isinstance(x, str) for x in row)
                or not row[0] or valid_gtin(row[0]) != row[0] or not row[1].strip() or not row[4].strip()):
            raise ValueError("Invalid catalog product")
        key = row[0].lstrip("0")
        if key in index:
            raise ValueError("Duplicate product identity")
        index[key] = row
    return index

def review_listings(current):
    """Remove ambiguous keys before the strict validation and raw overlap checks."""
    rows, issues, disputed = {}, [], set()
    for row in current["rows"]:
        try:
            key = next(iter(catalog_index([row])))
        except ValueError:
            code = row[0] if isinstance(row, list) and row and isinstance(row[0], str) else None
            issues.append({"code": code, "reason": "invalid_listing", "action": "omitted"})
            if code:
                disputed.add(code.lstrip("0"))
            continue
        if key in rows and key not in disputed:
            disputed.add(key)
            issues.append({"code": row[0], "reason": "duplicate_listing", "action": "omitted"})
        rows[key] = row
    current["rows"] = [v for k,v in rows.items() if k not in disputed]
    return issues


def preserve_listings(prior, current):
    """Keep old basket identities separate from the raw rows used for price eligibility."""
    before = date.fromisoformat(prior["updated"])
    after = date.fromisoformat(current["updated"])
    if not before <= after <= datetime.now(timezone.utc).date():
        raise ValueError("Invalid catalog date")
    old = catalog_index(prior["rows"])
    new = catalog_index(current["rows"])
    if not new or len(new.keys() & old.keys()) * 5 < len(old) * 4:
        raise ValueError("Incomplete product catalog")
    # Compare with what shoppers saw, even after consecutive incomplete refreshes.
    history = prior.get("preserved", [])
    archived = catalog_index([r[0] for r in history])
    dates = {}
    for row, stamp, reason in history:
        key = row[0].lstrip("0")
        if date.fromisoformat(stamp) > before or reason != ("changed" if key in old else "missing"):
            raise ValueError("Invalid catalog history")
        dates[key] = stamp
    old.update(archived)
    preserved = [[row, dates.get(key, prior["updated"]), "changed" if key in new else "missing"]
                 for key, row in old.items() if new.get(key) != row]
    preserved.sort(key=lambda item: item[0][0])
    if preserved:
        current["preserved"] = preserved
    else:
        current.pop("preserved", None)
    missing = len(old.keys() - new.keys())
    return {"missing": missing, "changed": len(preserved) - missing,
            "added": len(new.keys() - old.keys()), "searchable": len(old.keys() | new.keys())}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--cache',type=Path)
    parser.add_argument('--shufersal-xml',type=Path)
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        cache=args.cache or Path(tmp)
        cache.mkdir(parents=True,exist_ok=True)
        groups={'שופרסל':shufersal(args.shufersal_xml)}
        with ThreadPoolExecutor(max_workers=2) as pool:
            for name,group in zip(['רמי לוי','ויקטורי'],pool.map(lambda chain:chain_rows(chain,cache),['ramilevi','victory'])): groups[name]=group
    products={}
    seen=Counter()
    for rows in groups.values():
        for p in {r[0].lstrip('0'):r for r in rows}.values():
            key=p[0].lstrip('0')
            seen[key]+=1
            if key not in products:
                products[key]=p
                continue
            current=products[key]
            if current[1].endswith(('.',',')) and not p[1].endswith(('.',',')):
                current[1]=p[1]
                current[4]=p[4]
            if not current[2] and p[2]: current[2]=p[2]
            if not current[3] and p[3]: current[3]=p[3]
    # Preserve the reviewed consumer-facing brand for the same exact featured SKU across sources.
    with (ROOT/'scripts/featured-products.tsv').open() as f:
        curated={r['barcode']:{k:r[k] for k in ['name','brand','size','category']} for r in csv.DictReader(f,delimiter='\t')}
    for id,fields in curated.items():
        row=products.get(id.lstrip('0'))
        if row and fields['brand']:row[2]=fields['brand']
    # Shared barcodes come first for broad branch matching. The UI pins curated staple products.
    ordered=sorted(products.values(),key=lambda r:(-seen[r[0].lstrip('0')],r[4]=='מוצרים נוספים',r[1]))
    sourceCounts={chain:len({r[0].lstrip('0') for r in rows}) for chain,rows in groups.items()}
    data={'updated':datetime.now(timezone.utc).date().isoformat(),'sourceCounts':sourceCounts,'sources':[SHUF,TABLE],'rows':ordered}
    dest=ROOT/'dist/data/assortment.json'
    if dest.exists():
        if args.cache:
            issues = review_listings(data)
            (args.cache/'catalog-review.json').write_text(json.dumps(issues))
        preserve_listings(json.loads(dest.read_bytes()), data)
    (ROOT/'dist/data/featured-labels.json').write_text(json.dumps(curated,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=dest.parent,delete=False) as t:json.dump(data,t,ensure_ascii=False,separators=(',',':'));path=t.name
    Path(path).replace(dest)
    print(len(data['rows']),sourceCounts,flush=True)
if __name__=='__main__':main()
