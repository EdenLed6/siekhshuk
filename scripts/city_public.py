"""Bounded City Market full publications matched to the physical directory."""
from datetime import datetime
from http.client import HTTPException
from html import unescape
import json
import os
from pathlib import Path
import re
from urllib.request import urlopen

BASE = 'https://www.citymarket-shops.co.il'
SID = 'citymarket:citymarket|1|29'
EDI = '7290000000003'
BRANCHES = {
    SID: 'סיטי מרקט עין גנים, עין גנים 65 פתח תקווה',
    'citymarket:citymarket|1|1': 'סיטי מרקט חולון, שנקר 25 חולון',
    'citymarket:citymarket|1|31': 'מתוק בשוק הכרמל בע"מ, דניאל 25 תל אביב',
}


def number(sid):
    if sid not in BRANCHES:
        raise ValueError('Unexpected City Market target')
    return sid.rsplit('|', 1)[1].zfill(3)


def directory(day):
    return f'{BASE}/?d={day.isoformat()}&t=1&f=1'


def validate_file(sid, name, url, day):
    prefix = f'PriceFull{EDI}-{number(sid)}-'
    _validate_name(prefix, name, url, day)


def _validate_name(prefix, name, url, day):
    if (url != directory(day) or
            not re.fullmatch(prefix + day.strftime('%Y%m%d') + r'[0-9]{4}\.xml\.gz', name)):
        raise ValueError('Unexpected City Market branch or day')
    datetime.strptime(name[-11:-7], '%H%M')


def select(html, day, sid=SID):
    prefix = f'PriceFull{EDI}-{number(sid)}-'
    return _select(html, day, prefix, BRANCHES[sid])


class ListingIssue(ValueError):
    """Only fixed reason codes may enter the public discovery artifact."""


def _select(html, day, prefix, label):
    candidates = set()
    for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', html, re.S):
        cells = re.findall(r'<td\b[^>]*>(.*?)</td>', row, re.S)
        fields = [' '.join(unescape(re.sub('<[^>]*>', ' ', c)).split()) for c in cells]
        if len(fields) < 3 or not fields[2].startswith(prefix):
            continue
        name = fields[2] + '.xml.gz'
        try:
            _validate_name(prefix, name, directory(day), day)
            stamp = datetime.strptime(fields[2][len(prefix):], '%Y%m%d%H%M')
        except ValueError as exc:
            raise ListingIssue('invalid_filename_or_date') from exc
        paths = re.findall(r'href="(/downloadFile/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})"', cells[-1])
        if len(fields) != 7:
            raise ListingIssue('column_count')
        if fields[0] != stamp.strftime('%d-%m-%Y %H:%M'):
            raise ListingIssue('timestamp_mismatch')
        if fields[1] != label:
            raise ListingIssue('label_mismatch')
        if fields[3:5] != ['Prices', 'מלא']:
            raise ListingIssue('not_full_prices')
        if len(paths) != 1:
            raise ListingIssue('invalid_link')
        candidates.add((name, paths[0]))
    if not candidates:
        raise ListingIssue('prefix_unparsed' if prefix in html else 'prefix_not_seen')
    latest = max(candidates)
    if sum(name == latest[0] for name, path in candidates) != 1:
        raise ListingIssue('ambiguous_latest')
    return latest


def _discover(day, listing):
    root = os.environ.get('PRICE_DIAGNOSTICS')
    if not root:
        return
    try:
        chain = 'citymarket:citymarket'
        path = Path(__file__).resolve().parents[1] / 'dist/data/branches.json'
        blocked = set(json.loads(os.environ.get('PRICE_BLOCKED_STORES', '[]')))
        stores = [s for s in json.loads(path.read_bytes())['stores'] if s['id'].startswith(chain+'|')]
        # The filename has no subchain. Require a unique directory number and exact label.
        numbers = [s['id'].rsplit('|', 1)[-1] for s in stores]
        files, issues = {}, {}
        for store, key in zip(stores, numbers):
            sid, label = store['id'], store.get('name')
            if (not label or numbers.count(key) != 1 or sid != f'{chain}|1|{key}' or sid in blocked
                    or store['status'] != 'physical' or 'retainedAsOf' in store or label != BRANCHES.get(sid, label)):
                continue
            try:
                files[sid] = _select(listing, day, f'PriceFull{EDI}-{key.zfill(3)}-', label)[0]
            except ListingIssue as exc:
                if sid in BRANCHES:
                    issues[sid] = str(exc)
            except ValueError:
                if sid in BRANCHES:
                    issues[sid] = 'invalid_listing'
        report = dict(chain=chain, date=str(day), files=files)
        if issues:
            report['selectionIssues'] = issues
        (Path(root)/'discovery-citymarket.json').write_text(
            json.dumps(report, sort_keys=True), encoding='utf8')
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        print('::warning::City Market discovery unavailable', type(exc).__name__, flush=True)


def download(url, limit):
    with urlopen(url, timeout=25) as response:
        if response.geturl() != url or response.status != 200:
            raise ValueError('Unexpected City Market origin')
        payload = response.read(limit + 1)
        if not payload or len(payload) > limit:
            raise ValueError('Invalid City Market publication size')
        return payload, response.headers.get_filename()


def publications(day, ids):
    if not ids or ids - BRANCHES.keys():
        raise ValueError('Unexpected City Market target')
    url = directory(day)
    html, _ = download(url, 2_000_000)
    listing = html.decode('utf8')
    _discover(day, listing)
    results = {}
    for sid in BRANCHES:
        if sid not in ids:
            continue
        try:
            name, path = select(listing, day, sid)
            payload, attachment = download(BASE + path, 5_000_000)
            if name != attachment:
                raise ValueError('City Market attachment mismatch')
            results[sid] = (name, url, payload)
        except (ValueError, OSError, HTTPException) as exc:
            reason = str(exc) if isinstance(exc, ListingIssue) else type(exc).__name__
            print('::warning::City Market file unavailable', sid, reason, flush=True)
            if getattr(exc, 'code', None) == 429 or (getattr(exc, 'headers', None) or {}).get('Retry-After'):
                break
    return results


def normalize(root, sid):
    # The listing omits the subchain. Require it in the XML before using any row.
    for tag, value in [('ChainId', EDI), ('SubChainId', '001'), ('StoreId', number(sid))]:
        fields = [e for e in root if e.tag.lower() == tag.lower()]
        if len(fields) != 1 or fields[0].tag != tag or fields[0].text != value:
            raise ValueError('City Market XML identity mismatch')
    items = root.find('Items')
    if str(len(items)) != items.get('Count'):
        raise ValueError('City Market item count mismatch')
    for item in items:
        if (item.tag != 'Item' or len({f.tag.lower() for f in item}) != len(item)
                or item.findtext('ItemStatus') not in ('0','1')):
            raise ValueError('Unexpected City Market item schema')
        field = item.find('BisWeighted')
        if field is None:
            raise ValueError('Missing City Market weight flag')
        field.tag = 'bIsWeighted'
