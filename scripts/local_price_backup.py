"""Isolated recovery of missing same-day pricebooks from a local connection."""
import argparse
import base64
import contextlib
import datetime as dt
import gzip
from http.client import IncompleteRead
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, HTTPRedirectHandler, Request
from zoneinfo import ZoneInfo

REPO = 'EdenLed6/siekhshuk'
ORIGIN = f'https://github.com/{REPO}.git'
SITE = 'https://siekhshuk.edenledom6.workers.dev/'
REPORT = 'dist/data/price-refresh-status.json'
BOOKS = 'server/retailer-pricebooks.json'
BRANCHES = 'dist/data/branches.json'
ARCHIVE = re.compile(r'price-history/physical-shufersal/[0-9a-f]{64}\.json\.gz')
PINNED = ('local_price_backup','local_book_guard','nightly_price_refresh','refresh_retailer_pricebooks',
          'rami_public','laib_public','city_public','retailer_reconciliation','chain_evidence','directory_review',
          'price_row_review','range_row_review','weekly_offers')
SCRIPTS = Path(__file__).resolve().parent
CITY_WARNING = '::warning::City Market file unavailable '
CITY_REASONS = frozenset(('prefix_not_seen','prefix_unparsed','invalid_filename_or_date','column_count',
                          'timestamp_mismatch','label_mismatch','not_full_prices','invalid_link','ambiguous_latest'))


def local_now():
    return dt.datetime.now(ZoneInfo('Asia/Jerusalem'))


def today():
    return local_now().date()


def due(report, day):
    sources = [s for s in report.get('sources',[]) if s['source']=='retailer-shufersal']
    return (report.get('localDate')==str(day) and report.get('pendingWeekly')==[]
            and bool(re.fullmatch(r'[0-9]+-[0-9]+',report.get('runId','')))
            and len(sources)==1 and sources[0].get('status')=='partial'
            and bool(sources[0].get('retryBranches')))


def git(root, *args, data=None):
    proc = subprocess.run(['git','-c','core.autocrlf=false','-c','credential.interactive=false',*args],
                          cwd=root,input=data,capture_output=True,timeout=180,
                          env={**os.environ,'GIT_TERMINAL_PROMPT':'0','GCM_INTERACTIVE':'never'})
    if proc.returncode:
        raise RuntimeError('Git failed: '+args[0])
    return proc.stdout.decode('utf-8').strip()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def api(path, payload=None):
    # Use the signed-in Git account. Never put credentials on a command line or in a file.
    cred = git(SCRIPTS,'credential','fill',data=b'protocol=https\nhost=github.com\n\n')
    secret = dict(x.split('=',1) for x in cred.splitlines() if '=' in x)['password']
    request = Request(f'https://api.github.com/repos/{REPO}'+path,
                      data=json.dumps(payload).encode() if payload is not None else None,
                      headers={'Authorization':'Bearer '+secret,'Accept':'application/vnd.github+json',
                               'Content-Type':'application/json','User-Agent':'ChicShuk-local-recovery'})
    with build_opener(NoRedirect()).open(request,timeout=35) as response:
        if response.status == 204:
            return None
        return json.load(response)


def request_nightly(report, now, marker):
    # The existing single-instance Windows task can resume after sleep or a missed DST trigger.
    if not dt.time(1,17) <= now.time() < dt.time(3,15):
        print('Outside the nightly fallback window')
        return
    day = now.date().isoformat()
    if dt.date.fromisoformat(report['localDate']) >= now.date():
        print('Daily report already exists')
        return
    if marker.exists() and marker.read_text(encoding='ascii') == day:
        print('Nightly fallback already requested')
        return
    api('/actions/workflows/nightly-prices.yml/dispatches', dict(ref='main',inputs=dict(missed_day=day)))
    marker.write_text(day, encoding='ascii')
    print('Requested missing nightly refresh', day)


def request_weekly(report, now, marker):
    day = now.date().isoformat()
    if now.time() < dt.time(8,45) or (marker.exists() and marker.read_text(encoding='ascii') == day):
        return
    # Isolated Windows Python does not put the installed script directory on sys.path.
    sys.path.insert(0,str(SCRIPTS))
    try:
        from nightly_price_refresh import weekly_fallback_due
    finally:
        sys.path.pop(0)
    if not weekly_fallback_due(report,day):
        return
    api('/actions/workflows/nightly-prices.yml/dispatches', dict(ref='main',inputs=dict(weekly_day=day)))
    marker.write_text(day,encoding='ascii')
    print('Requested same-day weekly continuation',day)


def running():
    runs=api('/actions/workflows/nightly-prices.yml/runs?branch=main&per_page=10')
    return any(row['status']!='completed' for row in runs['workflow_runs'])


def remote(root):
    return git(root,'ls-remote','origin','refs/heads/main').split()[0]


def checked(head):
    path='/actions/workflows/ci.yml/runs?event=pull_request&head_sha='+head
    runs=[r for r in api(path)['workflow_runs'] if r['head_sha']==head and r['event']=='pull_request']
    if not runs or runs[0]['status']!='completed':
        return False
    run=runs[0]
    if run['conclusion']!='success':
        raise RuntimeError('Validation failed')
    jobs=api('/actions/runs/'+str(run['id'])+'/jobs')['jobs']
    if not any(j['name']=='test-and-build' and j['conclusion']=='success' for j in jobs):
        raise RuntimeError('No successful test-and-build')
    return True


def publish(root, day, base, head, number):
    pr=api('/pulls/'+str(number))
    if (pr['state']!='open' or pr['base']['ref']!='main' or pr['head']['sha']!=head
            or running() or remote(root)!=base or today()!=day):
        raise RuntimeError('Publication context changed')
    # The checked commit has exactly one parent, base. A concurrent push cannot be overwritten.
    git(root,'push','origin',head+':refs/heads/main')


def check_paths(files):
    if not {REPORT,BOOKS} <= files or any(
            path not in {REPORT,BOOKS} and not ARCHIVE.fullmatch(path) for path in files):
        raise ValueError('Unexpected staged paths')


def checkout(root):
    git(root.parent,'clone','--quiet','--depth=1','--single-branch','--branch=main',
        '--no-checkout',ORIGIN,str(root))
    git(root,'read-tree','HEAD')
    # Only data is checked out. Run the local reviewed copy, and stop if its upstream version changed.
    tracked={}
    for line in git(root,'ls-tree','-r','HEAD','--','scripts',REPORT,BRANCHES,BOOKS,'price-history').splitlines():
        info,path=line.split('\t',1)
        mode,kind,sha=info.split()
        if mode in ('100644','100755') and kind=='blob':
            tracked[path]=sha
    data=[REPORT,BRANCHES,BOOKS]
    data.extend(p for p in tracked if re.fullmatch(r'price-history/[\w-]+/[0-9a-f]{64}\.json\.gz',p))
    if any(p not in tracked for p in data):
        raise ValueError('Missing price input')
    git(root,'checkout-index','--stdin',data=('\n'.join(data)+'\n').encode())
    (root/'scripts').mkdir()
    for name in PINNED:
        rel='scripts/'+name+'.py'
        shutil.copyfile(SCRIPTS/(name+'.py'), root/rel)
        if git(root,'hash-object','--no-filters',rel)!=tracked[rel]:
            raise RuntimeError('Reinstall reviewed local scripts: '+name)
    return git(root,'rev-parse','HEAD')


def read(path):
    return json.loads(path.read_bytes())


def validate_candidate(root, day, before, books, audit):
    # This runs only inside the isolated copy, so imports use the matching physical directory.
    sys.path.insert(0,str(root/'scripts'))
    from local_book_guard import validate
    import nightly_price_refresh as nightly
    after=read(root/REPORT)
    new=read(root/BOOKS)
    blocked={s['id'] for s in read(root/BRANCHES)['stores'] if s.get('retainedAsOf') or s['status']!='physical'}
    added=validate(before,after,books,new,day,audit,blocked)
    if not added:
        return []
    record=next(s for s in after['sources'] if s['source']=='retailer-shufersal')
    archive='price-history/'+record['history']
    if not ARCHIVE.fullmatch(archive) or not (root/archive).is_file():
        raise ValueError('Missing pricebook history')
    if nightly.archive_snapshot(new,'retailer',day)!=record['history']:
        raise ValueError('History fingerprint mismatch')
    if json.loads(gzip.decompress((root/archive).read_bytes()))['sourceData']!=new:
        raise ValueError('Archive data mismatch')
    # Normalize only line endings for the Linux checkout.
    (root/BOOKS).write_bytes((root/BOOKS).read_bytes().replace(b'\r\n',b'\n'))
    git(root,'add','--',REPORT,BOOKS,archive)
    check_paths(set(git(root,'diff','--cached','--name-only').splitlines()))
    return sorted(added)


def collect(root, day, before):
    books=read(root/BOOKS)
    diagnostics=root.parent/'audit'
    env={k:v for k,v in os.environ.items() if not k.startswith(('PRICE_','PYTHON','GITHUB_'))}
    env.update(PRICE_BOOK_AUDIT=str(diagnostics),PYTHONUTF8='1',PYTHONNOUSERSITE='1',PYTHONDONTWRITEBYTECODE='1',
               TEMP=str(root.parent),TMP=str(root.parent))
    result=subprocess.run([sys.executable,'scripts/nightly_price_refresh.py','--books-only','--stage','refresh',
                           '--run-id',before['runId']],cwd=root,env=env,capture_output=True,timeout=540)
    if result.returncode:
        raise RuntimeError('Direct pricebook retry failed')
    # The scheduled launcher uses -I. Load only the installed branch list.
    sys.path.insert(0,str(SCRIPTS))
    try:
        from city_public import BRANCHES
    finally:
        sys.path.pop(0)
    for line in result.stdout.decode('utf-8',errors='replace').splitlines():
        if line.startswith(CITY_WARNING):
            sid, _, reason = line[len(CITY_WARNING):].partition(' ')
            if sid in BRANCHES and reason in CITY_REASONS:
                print(CITY_WARNING+sid,reason,flush=True)
        if line.startswith(('::warning::Public directory unavailable','::warning::No eligible current',
                            '::warning::LAIB listing unavailable','::warning::LAIB publication skipped')):
            print(line[:400],flush=True)
    return validate_candidate(root,day,before,books,read(diagnostics/'retailer-branches.json'))


def deliver(root, base, day, added):
    if running() or remote(root)!=base or today()!=day:
        raise RuntimeError('Base changed during collection')
    branch='data/local-books-'+base[:12]
    head=git(root,'-c','user.name=ChicShuk','-c','user.email=chicshuk@localhost',
             'commit-tree',git(root,'write-tree'),'-p',base,'-m','Recover verified same-day pricebooks')
    git(root,'push','origin',head+':refs/heads/'+branch)
    pr=api('/pulls',dict(head=branch,base='main',title='Recover verified same-day branch pricebooks',
                         body='Local direct-only recovery. Newly verified stores: '+', '.join(added)))
    print('Pending CI for PR',pr['number'],flush=True)
    deadline=time.monotonic()+1200
    while not checked(head):
        if time.monotonic()>=deadline:
            raise TimeoutError('No successful PR validation in time')
        time.sleep(30)
    publish(root,day,base,head,pr['number'])
    print('Published',head,flush=True)
    verify_live_report(head,read(root/REPORT))


def verify_live_report(head,expected):
    request=Request(SITE+'data/price-refresh-status.json?commit='+head,
                    headers={'User-Agent':'ChicShuk-Pricebook-Recovery/1.0','Cache-Control':'no-cache'})
    opener=build_opener(NoRedirect())
    for attempt in range(20):
        try:
            with opener.open(request,timeout=20) as response:
                if json.load(response)==expected:
                    print('Verified live report',head,flush=True)
                    return
            reason='report mismatch'
        except HTTPError as error:
            error.close()
            reason='HTTP '+str(error.code)
            if error.code not in (408,500,502,503,504) or 'Retry-After' in (error.headers or {}):
                raise RuntimeError('Live report verification stopped: '+reason) from error
        except (URLError,TimeoutError,ConnectionError,IncompleteRead) as error:
            reason=type(error).__name__
        print('Live report not confirmed',attempt+1,reason,flush=True)
        if attempt<19:
            time.sleep(15)
    raise TimeoutError('Publication not confirmed on site')


def published_report():
    return json.loads(base64.b64decode(api('/contents/'+REPORT+'?ref=main')['content']))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--publish',action='store_true')
    parser.add_argument('--scheduled',action='store_true')
    args=parser.parse_args()
    if running():
        print('Nightly refresh active, skipping')
        return
    report=published_report()
    now=local_now()
    if args.scheduled and now.hour < 8:
        if args.publish:
            request_nightly(report, now, SCRIPTS.parent/'last-nightly-request.txt')
        return
    day=now.date()
    if due(report,day):
        recover_direct(report,day,args.publish)
        # Direct publication can change main. Never dispatch against its starting snapshot.
        if not (args.scheduled and args.publish) or running() or today()!=day:
            return
        report=published_report()
    else:
        print('No pending same-day direct pricebooks')
    if args.scheduled and args.publish:
        request_weekly(report,local_now(),SCRIPTS.parent/'last-weekly-request.txt')


def recover_direct(report,day,publish_changes):
    print('Pending branches',next(s['retryBranches'] for s in report['sources'] if s['source']=='retailer-shufersal'),flush=True)
    with tempfile.TemporaryDirectory(prefix='chicshuk-books-') as tmp:
        root=Path(tmp)/'work'
        base=checkout(root)
        before=read(root/REPORT)
        if before!=report or today()!=day:
            raise RuntimeError('Newer report found')
        added=collect(root,day,before)
        print('New verified branches',added,flush=True)
        if publish_changes and added:
            deliver(root,base,day,added)


def scheduled():
    log=SCRIPTS.parent/'recovery.log'
    mode='w' if log.exists() and log.stat().st_size>=1024*1024 else 'a'
    with log.open(mode,encoding='utf-8',buffering=1) as out, contextlib.redirect_stdout(out):
        print(dt.datetime.now(ZoneInfo('Asia/Jerusalem')).isoformat(),'Starting local recovery')
        try:
            main()
        except Exception as error:
            print('Failed',type(error).__name__,str(error)[:160] if isinstance(error,RuntimeError) else '')
            raise
        print('Finished')


if __name__=='__main__':
    if '--publish' in sys.argv:
        scheduled()
    else:
        main()
