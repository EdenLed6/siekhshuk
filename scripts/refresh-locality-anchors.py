"""Build approximate settlement reference points from the CBS 2023 locality register (requires pyproj)."""
import json
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
from pyproj import Transformer

RESOURCE = 'd47a54ff-87f0-44b3-b33a-f284c0c38e5a'
ROOT = Path(__file__).resolve().parents[1]
source = f'https://data.gov.il/he/datasets/lamas/localities-in-israel/{RESOURCE}'
rows = []
if len(sys.argv) > 1:
    pages = [json.loads(Path(path).read_text())['result'] for path in sys.argv[1:]]
    rows = [row for page in pages for row in page['records']]
    total = pages[0]['total']
else:
    while True:
        params = urlencode({'resource_id': RESOURCE, 'limit': 500, 'offset': len(rows)})
        with urlopen('https://data.gov.il/api/3/action/datastore_search?' + params, timeout=45) as f:
            page = json.load(f)['result']
        rows.extend(page['records'])
        total = page['total']
        if len(rows) >= total or not page['records']:
            break
if len({row['_id'] for row in rows}) != total:
    raise ValueError('Incomplete CBS register')
project = Transformer.from_crs(2039, 4326, always_xy=True)
points = {}
for row in rows:
    packed = str(row['קואורדינטות'] or '')
    name = row['שם יישוב'].strip()
    if not (len(packed) == 12 and packed.isdecimal() and name and row['סך הכל אוכלוסייה 2023 - ארעי'] is not None):
        continue
    lon, lat = project.transform(int(packed[:6]), int(packed[6:]))
    if not (29.35 <= lat <= 33.5 and 34.15 <= lon <= 35.94):
        continue
    rural = (row['שם מעמד מונציפאלי'] or '').startswith('מועצה אזורית')
    points[name] = [round(lat, 6), round(lon, 6), int(rural)]
payload = {'source': source, 'year': 2023, 'points': dict(sorted(points.items()))}
out = ROOT/'dist/data/places/settlements.json'
tmp = out.with_suffix('.tmp')
tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))
tmp.replace(out)
print(f'{len(points)} CBS settlement reference points')
