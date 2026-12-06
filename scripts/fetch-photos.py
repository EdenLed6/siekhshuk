"""Prepare exact starter packshots. Retain the provenance of each downloaded photo."""
import concurrent.futures
import csv
import hashlib
import json
import urllib.request
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT/'dist/data'
PICTURES = ROOT/'dist/assets/products'
PICTURES.mkdir(exist_ok=True,parents=True)
META = DATA/'photo-provenance.json'
known = json.loads(META.read_text()) if META.exists() else {}
def read(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'SalMekomi/1.0 (grocery packshots)'}),timeout=12) as r:
        return r.read(1200001)
def format_of(b):
    if not 700<=len(b)<=1200000: return ''
    if b.startswith(b'\xff\xd8\xff'): return 'jpg'
    if b.startswith(b'RIFF') and b[8:12]==b'WEBP': return 'webp'
    if b.startswith(b'\x89PNG\r\n\x1a\n'): return 'png'
    return ''
def fetch_photo(row):
    code=row['barcode']
    if code in known and (ROOT/'dist'/known[code]['path'].lstrip('/')).is_file(): return code,known[code]
    off_url='https://world.openfoodfacts.org/product/'+code
    old=PICTURES/(code+'.jpg')
    if old.exists():
        # The first release contained only Open Food Facts front photos.
        return code, {'path':'/assets/products/'+old.name,'source':'Open Food Facts','sourceUrl':off_url,'sha256':hashlib.sha256(old.read_bytes()).hexdigest()}
    sources=[('רמי לוי','https://img.rami-levy.co.il/product/'+code+'/small.jpg'),('Zoozola','https://images.zoozola.co.il/images/products/full/'+code+'.webp')]
    for provider,url in sources:
        try:
            photo=read(url)
            extension=format_of(photo)
            if not extension: continue
            dest=PICTURES/(code+'.'+extension)
            dest.write_bytes(photo)
            return code,{'path':'/assets/products/'+dest.name,'source':provider,'sourceUrl':url,'sha256':hashlib.sha256(photo).hexdigest()}
        except OSError: pass
    return code,None
def main():
    rows=list(csv.DictReader((ROOT/'scripts/featured-products.tsv').open(),delimiter='\t'))
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        meta={code:entry for code,entry in pool.map(fetch_photo,rows) if entry}
    META.write_text(json.dumps(meta,ensure_ascii=False,indent=2))
    extra_path=DATA/'search-photo-provenance.json'
    extras=json.loads(extra_path.read_text()) if extra_path.exists() else {}
    combined={**extras,**meta}
    (DATA/'photos.json').write_text(json.dumps({code:m['path'] for code,m in combined.items()},indent=2))
    out=ROOT/'dist/photo-credits'
    out.mkdir(exist_ok=True)
    items=[]
    for row in rows:
        code=row['barcode']
        if code not in meta:continue
        m=meta[code];name=row['brand']+' '+row['name']+' · '+row['size']
        items.append('<li>'+escape(name)+' · <a href="'+escape(m['sourceUrl'])+'">'+escape(m['source'])+'</a></li>')
    produce_file=DATA/'produce-photo-provenance.json'
    produce_credits=[]
    if produce_file.is_file():
        produce=json.loads((DATA/'produce.json').read_text())['products']
        photo_meta=json.loads(produce_file.read_text())
        for product in produce:
            photo=photo_meta.get(product['id'])
            if not photo:continue
            url=photo.get('sourceUrl',photo.get('imageUrl',''))
            item=escape(product['name'])+' · <a href="'+escape(url)+'">'+escape(photo.get('title',photo['source']))+'</a>'
            if photo.get('author'):item+=' · '+escape(photo['author'])
            if photo.get('licenseUrl'):
                license_url=photo['licenseUrl']
                license_label='נחלת הכלל' if '/publicdomain/' in license_url else 'CC '+license_url.split('/licenses/')[1].strip('/').replace('/',' ').upper()
                item+=' · <a href="'+escape(license_url)+'">'+escape(license_label)+'</a> · '+escape(photo.get('edits',''))
            produce_credits.append('<li>'+item+'</li>')
    produce_section='<h2>צילומי המחשה לפירות וירקות לפי משקל</h2><ul>'+''.join(produce_credits)+'</ul>' if produce_credits else ''
    (out/'index.html').write_text('<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>צילומי המוצרים · סל מקומי</title><style>body{font:18px/1.7 Arial,sans-serif;max-width:720px;margin:3rem auto;padding:0 1.5rem;background:#faf9f2;color:#193b2a}a{color:#22563a}</style><a href="/">חזרה לסל מקומי</a><h1>צילומי המוצרים</h1><p>תמונות האריזות משויכות לברקוד המוצר. תמונות הנפתחות בעת החיפוש מגיעות מקטלוגי רמי לוי, שופרסל, Open Food Facts ו־Zoozola. זכויות הצילום והעיצוב שמורות לבעלי הזכויות. ייתכן שמראה האריזה השתנה.</p><p>צילומי קהילת <a href="https://world.openfoodfacts.org/">Open Food Facts</a> מופצים ברישיון <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA</a>.</p><p><a href="/data/search-photo-provenance.json">מקורות התמונות השמורות למוצרי חיפוש, לפי ברקוד</a></p><h2>מוצרי הפתיחה</h2><ul>'+''.join(items)+'</ul>'+produce_section+'</html>')
    print('Verified starter photos:',len(meta),'of',len(rows),flush=True)
if __name__=='__main__':main()
