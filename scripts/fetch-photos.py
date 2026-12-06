"""Prepare exact starter packshots. Retain the provenance of each downloaded photo."""
import concurrent.futures
import csv
import hashlib
import json
import urllib.request
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT/'dist/data'
PICTURES = ROOT/'dist/assets/products'
PICTURES.mkdir(exist_ok=True,parents=True)
META = DATA/'photo-provenance.json'
known = json.loads(META.read_text()) if META.exists() else {}
def read(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'SiekhShuk/1.0 (grocery packshots)'}),timeout=12) as r:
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
    subprocess.run(['node',str(ROOT/'scripts/photo-credits.mjs')],check=True)
    print('Verified starter photos:',len(meta),'of',len(rows),flush=True)
if __name__=='__main__':main()
