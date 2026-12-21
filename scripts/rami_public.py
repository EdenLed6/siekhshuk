"""Read the retailer's published, password-free Cerberus price directory."""
from datetime import datetime
from html.parser import HTMLParser
from http.client import HTTPException
import json
import os
from pathlib import Path
import re
from time import monotonic
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPCookieProcessor, HTTPRedirectHandler, Request, build_opener

ORIGIN = 'https://publishedprices.co.il'
SOURCE = 'https://www.rami-levy.co.il/he/price-transparency'
FULL = re.compile(r'PriceFull7290058140886-([0-9]{3})-([0-9]{3})-([0-9]{8}-[0-9]{6})\.gz(\.locked)?', re.I)
LEGACY = re.compile(r'PriceFull7290058140886-([0-9]{3})-([0-9]{12})\.gz(?:\.locked)?', re.I)


class PublicRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if newurl != ORIGIN + '/file' or req.full_url != ORIGIN + '/login/user':
            raise ValueError('Unexpected public price redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def read(opener, path, fields=None, limit=1024*1024):
    data = None if fields is None else urlencode(fields).encode()
    request = Request(ORIGIN + path, data=data)
    target = '/file' if path == '/login/user' else path
    with opener.open(request, timeout=15) as r:
        if r.status != 200 or r.url != ORIGIN + target:
            raise ValueError('Unexpected public price response')
        size = int(r.headers.get('Content-Length', -1))
        if size > limit:
            raise ValueError('Oversize price response')
        payload = r.read(limit + 1)
        if len(payload) > limit or (size != -1 and size != len(payload)):
            raise ValueError('Invalid price response length')
        return payload


class Tokens(HTMLParser):
    def __init__(self):
        super().__init__()
        self.values = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'meta' and values.get('name') == 'csrftoken':
            self.values.append(values.get('content'))


def token(page):
    parser = Tokens()
    parser.feed(page.decode('utf8'))
    parser.close()
    if len(parser.values) != 1 or not parser.values[0]:
        raise ValueError('Missing public session token')
    return parser.values[0]


def select(data, today, ids, *, unavailable=None):
    rows = data.get('aaData') if isinstance(data, dict) else None
    if not isinstance(rows, list) or str(data.get('iTotalDisplayRecords')) != str(len(rows)):
        raise ValueError('Incomplete public price directory')
    latest, ambiguous = {}, set()
    for row in rows:
        name = row.get('name') if isinstance(row, dict) else None
        if not isinstance(name, str):
            raise ValueError('Missing price file name')
        match = FULL.fullmatch(name)
        if not match:
            legacy = LEGACY.fullmatch(name)
            if not legacy:
                raise ValueError('Unrecognized price directory entry')
            # Older format omits the subchain. Never guess it.
            if datetime.strptime(legacy[2], '%Y%m%d%H%M').date() >= today:
                ambiguous.add(int(legacy[1]))
            continue
        stamp = datetime.strptime(match[3], '%Y%m%d-%H%M%S')
        sid = f'cerberus:ramilevi|{int(match[1])}|{int(match[2])}'
        if sid not in ids:
            continue
        previous = latest.get(sid)
        if previous is None or stamp > previous[0]:
            latest[sid] = (stamp, None if match[4] else name, int(match[2]))
        elif stamp == previous[0]:
            latest[sid] = (stamp, None, int(match[2]))
    selected = {sid: name for sid, (stamp, name, number) in latest.items()
                if name and stamp.date() == today and number not in ambiguous}
    if unavailable is not None:
        for sid in sorted(ids-selected.keys()):
            if int(sid.rsplit('|',1)[1]) in ambiguous:
                unavailable[sid] = 'ambiguous_subchain'
            elif sid not in latest:
                unavailable[sid] = 'missing_exact_branch'
            else:
                stamp, name, _ = latest[sid]
                reason = 'locked_or_duplicate' if not name else 'different_day'
                unavailable[sid] = f'{reason}:{stamp.date()}'
    return selected


def _discover(today, data):
    root = os.environ.get('PRICE_DIAGNOSTICS')
    if not root:
        return
    try:
        chain = 'cerberus:ramilevi'
        path = Path(__file__).resolve().parents[1] / 'dist/data/branches.json'
        blocked = set(json.loads(os.environ.get('PRICE_BLOCKED_STORES', '[]')))
        ids = {s['id'] for s in json.loads(path.read_bytes())['stores'] if s['id'].startswith(chain+'|')
               and s['status'] == 'physical' and 'retainedAsOf' not in s}
        files = select(data, today, ids - blocked)
        (Path(root)/'discovery-ramilevi.json').write_text(
            json.dumps(dict(chain=chain, date=str(today), files=files), sort_keys=True), encoding='utf8')
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        print('::warning::Rami Levy discovery unavailable', type(exc).__name__, flush=True)


def _directory_read(opener,path,*args,**kwargs):
    try:
        return read(opener,path,*args,**kwargs)
    except OSError as exc:
        if isinstance(exc,HTTPError) or not isinstance(getattr(exc,'reason',exc),TimeoutError):
            raise
        return read(opener,path,*args,**kwargs)


def publications(today, ids):
    if not ids:
        return {}
    deadline = monotonic() + 240
    opener = build_opener(PublicRedirect(), HTTPCookieProcessor())
    form = token(_directory_read(opener, '/login'))
    page = read(opener, '/login/user', {'username':'RamiLevi', 'password':'', 'r':'', 'csrftoken':form})
    raw = _directory_read(opener, '/file/json/dir', {'csrftoken':token(page), 'iDisplayLength':10000,
               'iDisplayStart':0, 'sSearch':'PriceFull', 'cd':'/'}, limit=8*1024*1024)
    data = json.loads(raw)
    unavailable = {}
    files = select(data, today, ids, unavailable=unavailable)
    _discover(today, data)
    if unavailable:
        print('::warning::No eligible current Rami Levy PriceFull for',unavailable,flush=True)
    result = {}
    for sid, name in sorted(files.items()):
        if monotonic() >= deadline:
            print('::warning::Public price request budget exhausted', flush=True)
            break
        try:
            payload = read(opener, '/file/d/' + name, limit=8*1024*1024)
            if not payload.startswith(b'\x1f\x8b\x08'):
                raise ValueError('Expected compressed price file')
        except (OSError, HTTPException, ValueError) as exc:
            print('Public price download skipped', sid, type(exc).__name__, flush=True)
            if isinstance(exc, HTTPError) and (exc.code == 429 or exc.headers is None or exc.headers.get('Retry-After')):
                break
            continue
        result[sid] = (name, SOURCE, payload)
    return result
