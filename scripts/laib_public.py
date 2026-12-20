"""Anonymous LAIB PriceFull downloads. XML and price validation happen downstream."""
from datetime import datetime
import gzip
from http.client import HTTPException
import io
import json
from pathlib import Path
import re
from time import monotonic
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, build_opener
import zlib

BASE = 'https://laibcatalog.co.il/webapi'
EDI = {'laib:victory': '7290696200003', 'laib:mshuk': '7290661400001'}
EXTRA = {'laib:victory|1|83','laib:victory|1|76','laib:victory|1|92',
         'laib:mshuk|1|76','laib:mshuk|1|40','laib:mshuk|2|35'}
LIMIT = 4 * 1024 * 1024
XML_LIMIT = 32 * 1024 * 1024
ERRORS = (OSError, ValueError, HTTPException, EOFError, zlib.error)


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_opener = build_opener(_NoRedirect())


def _read(url):
    try:
        return _download(url)
    except OSError as error:
        if isinstance(error, HTTPError) or not isinstance(getattr(error,'reason',error),TimeoutError):
            raise
        return _download(url,timeout=28)


def _download(url,timeout=12):
    if not url.startswith(BASE + '/'):
        raise ValueError('Unexpected LAIB source')
    with _opener.open(url, timeout=timeout) as response:
        if response.status != 200 or response.geturl() != url:
            raise ValueError('Unexpected LAIB response')
        body = response.read(LIMIT + 1)
        if not body or len(body) > LIMIT:
            raise ValueError('Invalid LAIB response size')
        return body


def _directory():
    path = Path(__file__).resolve().parents[1] / 'dist/data/branches.json'
    return {s['id']: s['name'] for s in json.loads(path.read_text(encoding='utf8'))['stores']
            if s['status'] == 'physical' and not s.get('retainedAsOf')}


def _listing(edi, kind):
    rows = json.loads(_read(f'{BASE}/api/get{kind}?edi={edi}'))
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise ValueError('Invalid LAIB listing')
    return rows


def _latest(sid, name, branches, files, today):
    chain, sub, store = sid.split('|')
    number = int(store)
    names = [row.get('name') for row in branches
             if type(row.get('number')) is int and row['number'] == number]
    if not name or names != [name]:
        raise ValueError('Unconfirmed branch name')
    prefix = f'PriceFull{EDI[chain]}-{int(sub):03}-{number:03}-'
    candidates = set()
    for row in files:
        if row.get('fileType') != 'pricefull' or type(row.get('branchNumber')) is not int or row['branchNumber'] != number:
            continue
        stamp = datetime.strptime(str(row.get('fileDate')), '%Y-%m-%d %H:%M:%S')
        if stamp.date() < today:
            continue
        filename = str(row.get('fileName'))
        if stamp.date() != today or not re.fullmatch(prefix + r'[0-9]{8}-[0-9]{6}\.gz', filename):
            raise ValueError('Mismatched PriceFull listing')
        # The listing time can be a few seconds later than the filename.
        if datetime.strptime(filename[len(prefix):], '%Y%m%d-%H%M%S.gz').date() != today:
            raise ValueError('Unexpected publication date')
        candidates.add(filename)
    if not candidates:
        raise ValueError('Missing daily PriceFull')
    return max(candidates)


def _throttled(error,pause):
    if isinstance(error, HTTPError) and (error.code==429 or error.headers.get('Retry-After')):
        if pause is not None:
            pause.set()
        return True
    return False


def publications(today, ids, *, pause=None):
    """Return exact store IDs mapped to (filename, public URL, gzip bytes), without prior-day reuse."""
    chains = {sid.split('|', 1)[0] for sid in ids}
    if len(chains) != 1 or len(ids - EXTRA) > 3 or not chains <= EDI.keys():
        return {}
    if pause is not None and pause.is_set():
        return {}
    # Two serial queues. Leave time for a final in-flight transfer and XML checks.
    deadline = monotonic() + 105
    edi = EDI[chains.pop()]
    directory = _directory()
    wanted = sorted(directory.keys() & ids)
    if not wanted:
        return {}
    try:
        branches = _listing(edi, 'branches')
        files = _listing(edi, 'files')
    except ERRORS as error:
        _throttled(error,pause)
        print('::warning::LAIB listing unavailable', edi, type(error).__name__,
              type(getattr(error,'reason',error)).__name__,getattr(error,'code',''),flush=True)
        return {}
    result = {}
    for sid in wanted:
        if monotonic() >= deadline:
            print('::warning::LAIB branch request budget exhausted', edi, flush=True)
            break
        try:
            filename = _latest(sid, directory[sid], branches, files, today)
            url = f'{BASE}/{edi}/{filename}'
            payload = _read(url)
            with gzip.GzipFile(fileobj=io.BytesIO(payload)) as source:
                if not 0 < len(source.read(XML_LIMIT + 1)) <= XML_LIMIT:
                    raise ValueError('Invalid LAIB file size')
            result[sid] = (filename, url, payload)
        except ERRORS as error:
            print('::warning::LAIB publication skipped', sid, type(error).__name__, flush=True)
            if _throttled(error,pause):
                break
    return result
