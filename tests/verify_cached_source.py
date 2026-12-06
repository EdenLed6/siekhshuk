"""Trace the shipped regional price observations to an actual ingestion run's saved API responses."""
import argparse
import json
from xml.etree import ElementTree
from collections import defaultdict
from decimal import Decimal
from pathlib import Path


def load(path):
    return json.loads(path.read_text(), parse_float=Decimal)


def branch_key(row):
    return row['chain'], str(row['sub_chain_id']), str(row['store_id'])


def verify(catalog, cache):
    evidence = defaultdict(set)
    locations = set()
    for path in cache.glob('*.json'):
        document = load(path)
        if isinstance(document.get('stores'), list):
            for store in document['stores']:
                if store.get('store_type') == '1':
                    locations.add((branch_key(store), store['city_code'], (store['address'] or '').strip()))
        if document.get('table') != 'prices_market':
            continue
        for row in document['rows']:
            if str(row['is_weighted']) != '0' or str(row['item_status']).strip() == '0' or row['item_price'] is None:
                continue
            amount = Decimal(str(row['item_price'])) * 100
            if amount.is_finite() and amount > 0 and amount == amount.to_integral_value():
                key = (branch_key(row), row['item_code_bare'], row['as_of'], row['city_code'])
                evidence[key].add(amount)
    observations = 0
    for store in catalog['stores']:
        branch = store['chainId'], store['subChainId'], store['storeId']
        if (branch, store['cityCode'], store['address']) not in locations:
            raise ValueError(f"No matching physical branch, city and address for {store['id']}")
        for code, cents in store['prices'].items():
            key = (branch, code, store['asOf'], store['cityCode'])
            if evidence[key] != {cents}:
                raise ValueError(f"Published {cents}; source {evidence[key]}; {key}")
            observations += 1
    if not observations:
        raise ValueError('No verifiable published prices')
    print(f"Traced {observations} branch/item prices and {len(catalog['stores'])} physical addresses to cached upstream API responses.")

def verify_shufersal(catalog, xml_file):
    document = ElementTree.parse(xml_file).getroot()
    branch = next(s for s in catalog['stores'] if s['chainId'] == 'shufersal:shufersal'
                  and int(s['subChainId']) == int(document.findtext('SubChainID'))
                  and int(s['storeId']) == int(document.findtext('StoreID')))
    retailer_prices = defaultdict(set)
    for item in document.findall('.//Item'):
        code, value = item.findtext('ItemCode'), item.findtext('ItemPrice')
        if code and value and item.findtext('bIsWeighted') == '0':
            retailer_prices[code].add(Decimal(value) * 100)
    for code, cents in branch['prices'].items():
        if retailer_prices[code] != {cents}:
            raise ValueError(f"Shufersal XML mismatch: {branch['address']}, {code}, {cents}, {retailer_prices[code]}")
    print(f"Traced all {len(branch['prices'])} published items at Shufersal {branch['address']} to the retailer's PriceFull XML.")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path, help='Raw response cache from the matching snapshot ingestion run')
    parser.add_argument('--catalog', type=Path, default=Path(__file__).resolve().parents[1] / 'dist/data/catalog.json')
    parser.add_argument('--shufersal-xml', type=Path, help='Matching retailer PriceFull XML for an included Shufersal branch')
    args = parser.parse_args()
    published = load(args.catalog)
    verify(published, args.cache)
    if args.shufersal_xml:
        verify_shufersal(published, args.shufersal_xml)
