import gzip
import io
import json
import sys
import unittest
from urllib.error import HTTPError
from datetime import date
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import laib_public as laib

TODAY = date(2026, 1, 12)
V = 'laib:victory|1|1'
M = 'laib:mshuk|2|1'
SECOND = 'laib:victory|1|2'
BASE = 'https://laibcatalog.co.il/webapi'
EDI = '7290696200003'
BODY = gzip.compress(b'<Root/>')


def publication(number=1, edi=EDI, sub=1, clock='051614'):
    return dict(branchNumber=number, fileType='pricefull', fileDate='2026-01-12 05:16:15',
                fileName=f'PriceFull{edi}-{sub:03}-{number:03}-20260112-{clock}.gz')


class PublicPriceFiles(unittest.TestCase):
    def setUp(self):
        self.warning = self.enterContext(patch('builtins.print'))
        self.names = [{'number': 1, 'name': 'Main'}, {'number': 2, 'name': 'North'}]
        self.files = [publication()]
        self.bodies = {}
        self.downloads = []
        self.directory = {V: 'Main', M: 'Main', SECOND: 'North'}
        self.enterContext(patch.object(laib, '_directory', return_value=self.directory))
        self.fetch = self.enterContext(patch.object(laib, '_read', side_effect=self.read))

    def read(self, url):
        if '/api/getbranches?' in url:
            return json.dumps(self.names).encode()
        if '/api/getfiles?' in url:
            return json.dumps(self.files).encode()
        self.downloads.append(url)
        data = self.bodies.get(url.rsplit('/', 1)[-1], BODY)
        if isinstance(data, Exception):
            raise data
        return data

    def test_official_urls_newest_per_branch_and_exact_edi(self):
        for sid, edi, sub in [(V, EDI, 1), (M, '7290661400001', 2)]:
            current = publication(edi=edi, sub=sub)
            self.files = [current, publication(edi=edi, sub=sub, clock='030000')]
            name = current['fileName']
            url = f'{BASE}/{edi}/{name}'
            self.assertEqual(laib.publications(TODAY, {sid}), {sid: (name, url, BODY)})
            self.fetch.assert_any_call(f'{BASE}/api/getbranches?edi={edi}')
            self.fetch.assert_any_call(f'{BASE}/api/getfiles?edi={edi}')
            self.assertEqual(self.downloads.pop(), url)
            self.assertFalse(self.downloads)

    def test_identity_date_and_path_rejections(self):
        for changes in [dict(fileName=publication(edi='7290661400001')['fileName']),
                        dict(fileName=publication(sub=2)['fileName']),
                        dict(fileName=publication(number=2)['fileName']),
                        dict(fileName='../' + publication()['fileName']),
                        dict(fileName=publication(clock='253059')['fileName']),
                        dict(fileName=publication()['fileName'].replace('20260112', '20260111')),
                        dict(fileDate='2026-01-11 23:59:00'), dict(fileType='price'),
                        dict(branchNumber=2), dict(branchNumber=True)]:
            with self.subTest(changes=changes):
                self.files = [{**publication(), **changes}]
                self.assertEqual(laib.publications(TODAY, {V}), {})
        self.assertFalse(self.downloads)

    def test_ambiguous_or_changed_branch_and_conflicting_listing(self):
        self.names.append({'number': 1, 'name': 'Moved'})
        self.assertFalse(laib.publications(TODAY, {V}))
        self.names.pop(0)
        self.assertFalse(laib.publications(TODAY, {V}))
        self.names[-1]['name'] = 'Main'
        self.files.append(publication(sub=2))
        self.assertFalse(laib.publications(TODAY, {V}))
        self.assertFalse(self.downloads)

    def test_latest_failure_never_falls_back_to_earlier_file_or_drops_other_branch(self):
        self.files.extend([publication(2), publication(clock='035959')])
        for failure in (OSError('offline'), b'<html>not a book</html>', BODY[:-3]):
            self.downloads.clear()
            self.bodies[publication()['fileName']] = failure
            self.assertEqual(list(laib.publications(TODAY, {V, SECOND})), [SECOND])
            self.assertEqual(len(self.downloads), 2)

    def test_bad_directory_and_missing_list(self):
        self.fetch.side_effect = OSError('offline')
        self.assertFalse(laib.publications(TODAY, {V}))
        self.warning.assert_called_once()
        self.fetch.side_effect = lambda url: b'{}'
        self.assertFalse(laib.publications(TODAY, {V}))

    def test_limit_decompressed_size_and_branch_budget(self):
        with patch.object(laib, 'XML_LIMIT', len(b'<Root/>')-1):
            self.assertFalse(laib.publications(TODAY, {V}))
        self.fetch.reset_mock()
        self.assertFalse(laib.publications(TODAY, {V, SECOND, 'laib:victory|1|3', 'laib:victory|1|4'}))
        self.fetch.assert_not_called()

    def test_stop_on_rate_limit(self):
        self.files=[publication(),publication(2)]
        self.bodies[self.files[0]['fileName']]=HTTPError(BASE,429,'Too many requests',{},None)
        self.assertEqual(laib.publications(TODAY,{V,SECOND}),{})
        self.assertEqual(len(self.downloads),1)

    def test_reviewed_expansion_shares_one_listing_and_keeps_identity_guards(self):
        ids={V,SECOND}
        for number in (35,76,83,92):
            sid='laib:victory|1|'+str(number)
            ids.add(sid)
            self.names.append(dict(number=number,name='Store '+str(number)))
            self.directory[sid]='Store '+str(number)
        self.files=[publication(n) for n in (1,2,35,76,83,92)]
        self.assertEqual(set(laib.publications(TODAY,ids)),ids)
        self.assertEqual(self.fetch.call_count,8)
        self.names[-1]['name']='Wrong'
        missing='laib:victory|1|92'
        self.assertEqual(set(laib.publications(TODAY,ids)),ids-{missing})
        self.assertEqual(laib.publications(TODAY,ids|{'laib:victory|1|3'}),{})

    def test_does_not_discard_an_accepted_file_when_network_budget_runs_out(self):
        self.files.append(publication(2))
        with patch.object(laib,'monotonic',side_effect=[0,1,180]):
            self.assertEqual(set(laib.publications(TODAY,{V,SECOND})),{V})
        self.assertEqual(len(self.downloads),1)

    def test_no_request_for_unrecognized_or_mixed_stores(self):
        for ids in [set(), {M, V}, {'laib:other|1|1'}, {'laib:victory|1|999'}]:
            self.assertFalse(laib.publications(TODAY, ids))
        self.fetch.assert_not_called()


class NetworkBounds(unittest.TestCase):
    def test_slow_connections_get_one_longer_retry_but_not_http_failures(self):
        from urllib.error import URLError
        url=BASE+'/api/getfiles?edi='+EDI
        for error in (TimeoutError(),URLError(TimeoutError())):
            response=io.BytesIO(b'[]')
            response.status=200
            response.geturl=lambda:url
            with patch.object(laib._opener,'open',side_effect=[error,response]) as op:
                self.assertEqual(laib._read(url),b'[]')
                waits=[call.kwargs['timeout'] for call in op.call_args_list]
                self.assertEqual(len(waits),2)
                self.assertGreater(waits[1],waits[0])
                self.assertLessEqual(sum(waits),45)
        with patch.object(laib._opener,'open',side_effect=HTTPError(url,503,'busy',{'Retry-After':'40'},None)) as op:
            with self.assertRaises(HTTPError):laib._read(url)
            op.assert_called_once()

    def test_single_timeout_retry_and_no_retry_on_rate_limit(self):
        from urllib.error import URLError
        url=BASE+'/api/getbranches?edi='+EDI
        error=URLError(TimeoutError())
        response=io.BytesIO(b'[]')
        response.status=200
        response.geturl=lambda:url
        with patch.object(laib._opener,'open',side_effect=[error,response]) as op:
            self.assertEqual(laib._read(url),b'[]')
            self.assertEqual(op.call_count,2)
        with patch.object(laib._opener,'open',side_effect=error) as op:
            with self.assertRaises(URLError):laib._read(url)
            self.assertEqual(op.call_count,2)
        with patch.object(laib._opener,'open',side_effect=HTTPError(url,429,'pause',{},None)) as op:
            with self.assertRaises(HTTPError):laib._read(url)
            self.assertEqual(op.call_count,1)

    def test_public_only_no_redirect_and_response_size_limit(self):
        self.assertIsNone(laib._NoRedirect().redirect_request(None, None, 302, '', {}, 'https://other.example/'))
        with patch.object(laib, '_opener') as client:
            for url in ['http://laibcatalog.co.il/webapi/1', 'https://other.example/webapi/1']:
                with self.assertRaises(ValueError):
                    laib._read(url)
            client.open.assert_not_called()
            url = BASE + '/api/getbranches?edi=' + EDI
            for end, body in [('https://other.example/', b'[]'), (url, b'x' * (laib.LIMIT + 1))]:
                response = io.BytesIO(body)
                response.status = 200
                response.geturl = lambda: end
                client.open.return_value = response
                with self.assertRaises(ValueError):
                    laib._read(url)
