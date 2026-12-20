"""One bounded City Market full publication, independently matched to the physical directory."""
from datetime import datetime
from html import unescape
import re
from urllib.request import urlopen

BASE = 'https://www.citymarket-shops.co.il'
SID = 'citymarket:citymarket|1|29'
EDI = '7290000000003'
PREFIX = f'PriceFull{EDI}-029-'
BRANCH = 'סיטי מרקט עין גנים, עין גנים 65 פתח תקווה'


def directory(day):
    return f'{BASE}/?d={day.isoformat()}&t=1&f=1'


def validate_file(sid, name, url, day):
    if (sid != SID or url != directory(day) or
            not re.fullmatch(PREFIX + day.strftime('%Y%m%d') + r'[0-9]{4}\.xml\.gz', name)):
        raise ValueError('Unexpected City Market branch or day')
    datetime.strptime(name[-11:-7], '%H%M')


def select(html, day):
    candidates = set()
    for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', html, re.S):
        cells = re.findall(r'<td\b[^>]*>(.*?)</td>', row, re.S)
        fields = [' '.join(unescape(re.sub('<[^>]*>', ' ', c)).split()) for c in cells]
        if len(fields) < 3 or not fields[2].startswith(PREFIX):
            continue
        name = fields[2] + '.xml.gz'
        validate_file(SID, name, directory(day), day)
        stamp = datetime.strptime(fields[2][len(PREFIX):], '%Y%m%d%H%M')
        paths = re.findall(r'href="(/downloadFile/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})"', cells[-1])
        if (len(fields) != 7 or fields[0] != stamp.strftime('%d-%m-%Y %H:%M')
                or fields[1] != BRANCH or fields[3:5] != ['Prices', 'מלא'] or len(paths) != 1):
            raise ValueError('Ambiguous City Market listing')
        candidates.add((name, paths[0]))
    if not candidates:
        raise ValueError('Missing City Market publication')
    latest = max(candidates)
    if sum(name == latest[0] for name, path in candidates) != 1:
        raise ValueError('Multiple latest City Market publications')
    return latest


def download(url, limit):
    with urlopen(url, timeout=25) as response:
        if response.geturl() != url or response.status != 200:
            raise ValueError('Unexpected City Market origin')
        payload = response.read(limit + 1)
        if not payload or len(payload) > limit:
            raise ValueError('Invalid City Market publication size')
        return payload, response.headers.get_filename()


def publications(day, ids):
    if ids != {SID}:
        raise ValueError('Unexpected City Market target')
    url = directory(day)
    html, _ = download(url, 2_000_000)
    name, path = select(html.decode('utf8'), day)
    payload, attachment = download(BASE + path, 5_000_000)
    if name != attachment:
        raise ValueError('City Market attachment mismatch')
    return {SID: (name, url, payload)}


def normalize(root):
    # The listing omits the subchain. Require it in the XML before using any row.
    for tag, value in [('ChainId', EDI), ('SubChainId', '001'), ('StoreId', '029')]:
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
