from datetime import date
import io
import json
from pathlib import Path
import sys
import unittest
from urllib.error import HTTPError
from urllib.parse import parse_qs
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import rami_public as feed

DAY = date(2026, 1, 2)
SID = 'cerberus:ramilevi|1|34'
FILE = 'PriceFull7290058140886-001-034-20260102-121500.gz'
BOOK = b'\x1f\x8b\x08payload'


def directory(*files):
    return {'iTotalDisplayRecords': len(files), 'aaData': [{'name': f} for f in files]}


def response(body, path):
    r = io.BytesIO(body)
    r.url = 'https://publishedprices.co.il' + path
    r.status = 200
    r.headers = {'Content-Length': str(len(body))}
    return r


class RamiPublicTests(unittest.TestCase):
    def test_public_directory_timeout_retry_does_not_repeat_login_form_or_rate_limit(self):
        from urllib.error import URLError
        with patch.object(feed,'build_opener') as create:
            opener=create.return_value
            opener.open.side_effect=[URLError(TimeoutError()),
                response(b'<meta name="csrftoken" content="start"/>','/login'),
                response(b'<meta name="csrftoken" content="next"/>','/file'),
                response(json.dumps(directory(FILE)).encode(),'/file/json/dir'),response(BOOK,'/file/d/'+FILE)]
            self.assertIn(SID,feed.publications(DAY,{SID}))
            self.assertEqual(sum(c.args[0].full_url.endswith('/login/user') for c in opener.open.call_args_list),1)
        with patch.object(feed,'build_opener') as create:
            opener=create.return_value
            opener.open.side_effect=HTTPError(feed.ORIGIN,429,'busy',{},None)
            with self.assertRaises(HTTPError):feed.publications(DAY,{SID})
            opener.open.assert_called_once()

    def test_select_only_exact_branch_and_latest_complete_file(self):
        older = FILE.replace('121500', '091100')
        data = directory(older + '.locked', FILE, older, FILE.replace('-001-', '-002-'),
                         FILE.replace('-034-', '-035-'), 'pricefull7290058140886-039-202601020100.gz.locked')
        self.assertEqual(feed.select(data, DAY, {SID}), {SID: FILE})
        self.assertEqual(feed.select(data, DAY, {'cerberus:other|1|34'}), {})

    def test_no_fallback_to_earlier_file(self):
        for newer in [FILE, FILE + '.locked', FILE.replace('121500','130000') + '.locked',
                      FILE.replace('20260102','20260103'), 'pricefull7290058140886-034-202601020101.gz']:
            with self.subTest(newer=newer):
                self.assertEqual(feed.select(directory(FILE, newer), DAY, {SID}), {})
        self.assertEqual(feed.select(directory(FILE), date(2026, 1, 3), {SID}), {})

    def test_budget_keeps_verified_responses_and_never_reads_remaining_files(self):
        first=FILE.replace('-034-','-001-')
        with patch.object(feed,'monotonic',side_effect=[0,1,300]),patch.object(feed,'read',side_effect=[
                b'<meta name="csrftoken" content="start">',b'<meta name="csrftoken" content="next">',
                json.dumps(directory(first,FILE)).encode(),BOOK]) as read:
            result=feed.publications(DAY,{SID,'cerberus:ramilevi|1|1'})
        self.assertEqual(set(result),{'cerberus:ramilevi|1|1'})
        self.assertEqual(read.call_count,4)

    def test_bad_directory_fails_closed(self):
        for invalid in [{}, dict(directory(FILE), iTotalDisplayRecords=2), directory('../' + FILE),
                        directory(FILE.replace('121500','250000')), directory(FILE + '?key=bad'),
                        directory(FILE.replace('7290058140886','7290058140880')), directory(None)]:
            with self.assertRaises(ValueError):
                feed.select(invalid, DAY, {SID})

    def test_only_public_session_and_per_file_isolation(self):
        other = 'cerberus:ramilevi|1|1'
        first = FILE.replace('-034-', '-001-')
        with patch.object(feed, 'build_opener') as create:
            opener = create.return_value
            opener.open.side_effect = [
                response(b'<meta name="csrftoken" content="start"/>', '/login'),
                response(b'<meta content="next" name="csrftoken"/>', '/file'),
                response(json.dumps(directory(first, FILE)).encode(), '/file/json/dir'),
                TimeoutError(), response(BOOK, '/file/d/' + FILE)]
            result = feed.publications(DAY, {SID, other})
            self.assertEqual(result, {SID: (FILE, 'https://www.rami-levy.co.il/he/price-transparency', BOOK)})
            calls = opener.open.call_args_list
            self.assertEqual(parse_qs(calls[1].args[0].data.decode()), {'username':['RamiLevi'], 'csrftoken':['start']})
            self.assertEqual(parse_qs(calls[2].args[0].data.decode())['csrftoken'], ['next'])
            self.assertTrue(all(call.kwargs['timeout'] == 15 for call in calls))

    def test_rate_limit_halts_further_downloads(self):
        first = FILE.replace('-034-', '-001-')
        ids = {SID, 'cerberus:ramilevi|1|1'}
        for code, headers in [(429, {}), (503, {'Retry-After':'60'})]:
            with patch.object(feed, 'build_opener') as create:
                opener = create.return_value
                opener.open.side_effect = [
                    response(b'<meta name="csrftoken" content="start"/>', '/login'),
                    response(b'<meta name="csrftoken" content="next"/>', '/file'),
                    response(json.dumps(directory(first, FILE)).encode(), '/file/json/dir'),
                    HTTPError('https://publishedprices.co.il/file/d/' + first, code, 'busy', headers, None)]
                self.assertEqual(feed.publications(DAY, ids), {})
                self.assertEqual(opener.open.call_count, 4)

    def test_reject_external_redirect_and_truncated_or_oversize_body(self):
        with self.assertRaises(ValueError):
            feed.PublicRedirect().redirect_request(None, None, 302, '', {}, 'https://other.example/file')
        with patch.object(feed, 'build_opener') as create:
            for payload, size in [(b'bad', 4), (b'bad', 10**8)]:
                r = response(payload, '/login')
                r.headers['Content-Length'] = str(size)
                create.return_value.open.return_value = r
                with self.assertRaises(ValueError):
                    feed.publications(DAY, {SID})
