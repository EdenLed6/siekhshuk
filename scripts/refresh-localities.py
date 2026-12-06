"""Generate the browser-local town suggestion index from the Central Bureau of Statistics."""
import concurrent.futures, json, os, tempfile, time
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.parse import quote, urlencode

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://gis.cbs.gov.il/arcgis/rest/services/' + quote('כללי') + '/MapServer/7'
def get(**params):
    url = BASE + '/query?' + urlencode(params)
    for attempt in range(3):
        try:
            with urlopen(Request(url,headers={'User-Agent':'SiekhShuk/1.0'}),timeout=30) as response:
                value=json.load(response)
                if 'error' in value: raise ValueError(value['error'])
                return value
        except OSError:
            if attempt==2: raise
            time.sleep(1+attempt)
ids=sorted(get(where='1=1',f='json',returnIdsOnly='true')['objectIds'])
def shapes(chunk):
    result=get(objectIds=','.join(map(str,chunk)),outFields='ShemYishuvHeb,SemelYishuv,ShnatIbud',outSR='4326',maxAllowableOffset='0.00035',geometryPrecision='4',returnGeometry='true',f='geojson')
    if len(result['features']) != len(chunk): raise ValueError('Locality batch incomplete')
    return result['features']
entries=[]
years=set()
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
    for group in pool.map(shapes,[ids[i:i+90] for i in range(0,len(ids),90)]):
        for feature in group:
            attrs=feature['properties']
            shape=feature['geometry']
            name=(attrs.get('ShemYishuvHeb') or '').strip()
            if not name or not shape or not attrs.get('SemelYishuv'):continue
            if shape['type'] not in ('MultiPolygon','Polygon'):continue
            polys=shape['coordinates'] if shape['type']=='MultiPolygon' else [shape['coordinates']]
            pts=[point for poly in polys for ring in poly for point in ring]
            if not pts:continue
            xs,ys=zip(*[(p[0],p[1]) for p in pts])
            entries.append([name,[min(xs),min(ys),max(xs),max(ys)],polys])
            years.add(attrs.get('ShnatIbud'))
if not any('תל אביב' in e[0] for e in entries) or len(entries)<1000:
    raise ValueError('Unexpected locality coverage')
data={'source':BASE,'years':sorted(y for y in years if y),'entries':entries}
dest=ROOT/'dist/data/localities.json'
with tempfile.NamedTemporaryFile(dir=dest.parent,mode='w',delete=False) as temp:
    json.dump(data,temp,ensure_ascii=False,separators=(',',':'))
os.replace(temp.name,dest)
print(len(entries),'locality shapes;',years,'source vintage;',dest.stat().st_size,'bytes')
