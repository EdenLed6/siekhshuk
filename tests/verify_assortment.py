"""Independently trace the expanded packaged-product index to the inputs of a matching build."""
import argparse
import html
import json
import re
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree

DIST = Path(__file__).resolve().parents[1] / 'dist'

def norm(value):
    return ' '.join(html.unescape(str(value or '')).split())

def trace(xml_path, cache_dir):
    evidence = defaultdict(set)
    for item in ElementTree.parse(xml_path).getroot().findall('.//Item'):
        if item.findtext('ItemType') != '1' or item.findtext('bIsWeighted') != '0' or item.findtext('ItemStatus') == '0':
            continue
        code=(item.findtext('ItemCode') or '').lstrip('0')
        names=(item.findtext('ItemName'),item.findtext('ManufactureItemDescription'))
        evidence[code].update(norm(n) for n in names if n)
    for path in cache_dir.glob('*.json'):
        data=json.loads(path.read_text())
        if data.get('table')!='prices_products':
            continue
        for item in data.get('rows',[]):
            if str(item.get('item_type'))!='1' or str(item.get('is_weighted'))!='0':
                continue
            code=str(item['item_code']).lstrip('0')
            names=(item.get('item_name'),item.get('manufacturer_item_description'))
            evidence[code].update(norm(n) for n in names if n)
    assortment=json.loads((DIST/'data/assortment.json').read_text())
    rows=assortment['rows']
    unsupported=[row for row in rows if row[0].lstrip('0') not in evidence]
    if unsupported: raise ValueError(f'{len(unsupported)} unknown barcodes: {unsupported[:3]}')
    print(f'Traced {len(rows)} of {len(rows)} packaged catalog barcodes to the raw price files or price-product records.')
    exact_names=sum(norm(row[1]) in evidence[row[0].lstrip('0')] for row in rows)
    print(f'{exact_names} display names also matched a raw item name/manufacturer item description after whitespace normalization.')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('shufersal_xml',type=Path)
    parser.add_argument('cache_dir',type=Path)
    args=parser.parse_args()
    trace(args.shufersal_xml,args.cache_dir)
