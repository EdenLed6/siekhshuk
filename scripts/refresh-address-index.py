"""Build an on-device Hebrew locality index. Requires osmium, shapely and numpy.
Usage: python scripts/refresh-address-index.py /path/to/israel-and-palestine-latest.osm.pbf
The Geofabrik Israel/Palestine OSM extract is available at https://download.geofabrik.de/asia/israel-and-palestine.html.
"""
import collections
import hashlib
import json
import os
from pathlib import Path
import re
import statistics
import sys
import tempfile

import numpy
import osmium
import shapely

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'dist/data/places'
SOURCE = Path(sys.argv[1])
def compact(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, mode='w', delete=False) as temp:
        json.dump(data, temp, separators=(',', ':'), ensure_ascii=False)
    os.chmod(temp.name, 0o644)
    os.replace(temp.name, path)

def coordinates(osm):
    if osm.is_node():
        return (osm.location.lon, osm.location.lat) if osm.location.valid() else None
    if not osm.is_way() or not osm.nodes: return None
    points = [(n.lon, n.lat) for n in osm.nodes if n.location.valid()]
    if not points: return None
    if osm.is_closed():
        shape = shapely.Polygon(points) if len(points) >= 4 else None
        if shape and not shape.is_empty:
            pt = shape.representative_point()
            return pt.x, pt.y
    return points[len(points)//2]

# National locality polygons preloaded by the same source pipeline used for GPS confirmation.
rows = json.loads((ROOT/'dist/data/localities.json').read_text())['entries']
names, polygons = [], []
for name, _, multipoly in rows:
    for outer, *holes in multipoly:
        if len(outer) < 4: continue
        names.append(name)
        polygons.append(shapely.Polygon(outer, [h for h in holes if len(h) >= 4]))
index = shapely.STRtree(polygons)
houses = collections.defaultdict(lambda:collections.defaultdict(dict))
streets = collections.defaultdict(lambda:collections.defaultdict(list))
areas = collections.defaultdict(dict)
conflicts = set()
batch = []
def process():
    if not batch: return
    geom = shapely.points(numpy.array([[entry[0], entry[1]] for entry in batch]))
    unique = {}
    for row,poly in zip(*index.query(geom, predicate='intersects')):
        if row not in unique: unique[row] = names[poly]
        elif unique[row] != names[poly]: unique[row] = None
    for row,city in unique.items():
        if not city: continue
        x,y,kind,name,num = batch[row]
        point=(round(y*1e5),round(x*1e5))
        if kind=='area': areas[city].setdefault(name,point)
        elif kind=='road': streets[city][name].append(point)
        else:
            house=houses[city][name]
            identity=(city,name,num)
            previous=house.get(num)
            if previous and max(abs(a-b) for a,b in zip(previous,point))>220:
                conflicts.add(identity)
            else: house.setdefault(num,point)
    batch.clear()

file = osmium.FileProcessor(str(SOURCE)).with_locations('flex_mem').with_filter(osmium.filter.KeyFilter('addr:housenumber','highway','place'))
for osm in file:
    tag=osm.tags.get
    if tag('addr:housenumber') and tag('addr:street'):
        kind,name,num = 'house',tag('addr:street'),tag('addr:housenumber').strip()
        if not num or len(num)>12 or not re.match(r'^\d',num): continue
    elif tag('highway') in {'residential','living_street','primary','secondary','tertiary','pedestrian','unclassified','trunk','service'} and osm.is_way():
        kind,name,num='road',tag('name:he') or tag('name'),''
    elif tag('place') in {'neighbourhood','quarter','suburb','industrial','borough'}:
        kind,name,num='area',tag('name:he') or tag('name'),''
    else:continue
    if not name or len(name)>100:continue
    p=coordinates(osm)
    if p:batch.append((*p,kind,name.strip(),num))
    if len(batch)>=25000:process()
process()
for city,name,num in conflicts: houses[city][name].pop(num,None)

OUTPUT.mkdir(parents=True,exist_ok=True)
manifest={}
counts=collections.Counter()
for city in sorted(set(houses)|set(streets)|set(areas)):
    roads=[]
    for name in sorted(set(streets[city])|set(houses[city])):
        h=houses[city].get(name,{})
        p=streets[city].get(name) or list(h.values())
        if not p:continue
        mid=(statistics.median(a for a,b in p),statistics.median(b for a,b in p))
        # Use a mapped point on the actual street nearest to the median position.
        lat,lon=min(p,key=lambda pt:(pt[0]-mid[0])**2+(pt[1]-mid[1])**2)
        compactH=[]
        for num in sorted(h):
            y,x=h[num]
            compactH.extend([num,y-lat,x-lon])
        roads.append([name,lat,lon,compactH])
        counts['addresses']+=len(h)
    areaList=sorted([name,*point] for name,point in areas[city].items())
    if not roads and not areaList:continue
    fname=hashlib.sha256(city.encode()).hexdigest()[:10]+'.json'
    compact(OUTPUT/fname,{'roads':roads,'areas':areaList})
    manifest[city]=fname
    counts['streets']+=len(roads)
    counts['neighborhoods']+=len(areaList)
counts['localities']=len(manifest)
compact(OUTPUT/'index.json',{'cities':manifest,'localityNames':sorted({name for name,_,_ in rows}),'counts':dict(counts),'upstream':'https://download.geofabrik.de/asia/israel-and-palestine.html','license':'https://www.openstreetmap.org/copyright'})
print(dict(counts),flush=True)
