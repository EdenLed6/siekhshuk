"""Reject unsafe publication after a local, same-day direct pricebook retry."""
import re
from datetime import date, timedelta
import city_public

import laib_public
import nightly_price_refresh as nightly
import rami_public
import refresh_retailer_pricebooks as feed
from retailer_reconciliation import audit_changes

RETAILER = 'retailer-shufersal'
SHUFERSAL = 'shufersal:shufersal'


def _parts(report, books, day, blocked):
    if report['localDate'] != day or report['pendingWeekly'] != []:
        raise ValueError('Recovery requires a completed daily report from today')
    sources = {s['source']:s for s in report['sources']}
    if len(sources) != len(report['sources']):
        raise ValueError('Duplicate source report')
    row = sources.pop(RETAILER)
    verified = set(row['verifiedBranches'])
    held = set(row['retainedBranches'])
    skipped = set(row.get('skippedBranches', []))
    retry = set(row['retryBranches'])
    if (verified & (held | blocked) or (verified | held) != books['stores'].keys()
            or skipped & books['stores'].keys() or retry != (held | skipped) - blocked
            or (held | skipped and row['status'] != 'partial')):
        raise ValueError('Inconsistent verified, retained or missing branches')
    return row, sources, verified, held, skipped


def _official_file(sid, book):
    chain, sub, store = sid.split('|')
    name = book['file']
    if sid in city_public.BRANCHES:
        return city_public.validate_file(sid, name, book['sourceUrl'], date.fromisoformat(book['asOf']))
    if chain == SHUFERSAL and store in feed.STORES:
        edi = '7290027600007'
        url = feed.DIRECTORY + store
    elif sid in feed.DIRECT:
        edi = feed.PUBLISHERS[chain]
        url = (f'{laib_public.BASE}/{edi}/{name}' if chain in laib_public.EDI else rami_public.SOURCE)
    else:
        raise ValueError('Unselected pricebook')
    match = re.fullmatch(r'PriceFull(\d+)-(\d+)-(\d+)-(\d{8})-?\d{4,6}\.gz', name, re.I | re.ASCII)
    if (not match or match[1] != edi or str(int(match[2])) != sub or str(int(match[3])) != store
            or match[4] != book['asOf'].replace('-', '') or book['sourceUrl'] != url):
        raise ValueError('Pricebook does not match its official branch and date')


def validate(before_report, after_report, before_books, after_books, today, audit, blocked):
    """Return newly active branch IDs. The caller publishes nothing for an empty set."""
    try:
        day = today.isoformat()
        prior, others, previous, held, skipped = _parts(before_report, before_books, day, blocked)
        row, current, verified, retained, missing = _parts(after_report, after_books, day, blocked)
        if (prior['status'] != 'partial' or not prior['retryBranches'] or not before_report['runId']
                or row['status'] not in {'updated', 'unchanged', 'partial'} or row.get('recoveryFailure')
                or after_report['stage'] != 'refresh' or after_report['verification'] != 'direct-retailer-only'
                or any(before_report[k] != after_report[k] for k in ('runId','attemptedAt','fullRefresh'))
                or others != current):
            raise ValueError('Not an isolated retry of the original report')
        if (not previous <= verified or verified - previous - set(prior['retryBranches'])
                or audit.keys() != previous | held | skipped or audit.keys() != verified | retained | missing):
            raise ValueError('Lost verified branch or unexpected retry target')

        for sid, entry in audit.items():
            if sid in missing:
                if entry['status'] != 'skipped':
                    raise ValueError('Missing branch has unexpected evidence')
                continue
            book = after_books['stores'][sid]
            old = before_books['stores'].get(sid)
            prior_shufersal = (sid in previous and sid.startswith(SHUFERSAL+'|') and entry['status']=='reused'
                               and old['asOf']==(today-timedelta(days=1)).isoformat())
            if prior_shufersal:
                if sid not in feed.VALID_BRANCHES:
                    raise ValueError('No verified physical branch')
                _official_file(sid, book)
            if sid in retained or (sid in previous and old['asOf'] == day) or prior_shufersal:
                expected = 'retained' if sid in retained else 'reused'
                if entry['status'] != expected or {**old,'prices':None} != {**book,'prices':None}:
                    raise ValueError('Protected branch or exclusions changed')
            else:
                if entry['status'] != 'accepted' or sid not in feed.VALID_BRANCHES:
                    raise ValueError('No accepted physical pricebook')
                _official_file(sid, book)
                if old:
                    previously_held = old.get('withheld', {}).keys() - feed.unpack(after_books, book).keys()
                    if any(book['withheld'].get(code) != book['asOf'] for code in previously_held):
                        raise ValueError('An unpriced item lost its withdrawal')
                # An existing Shufersal book may still be the latest file. It cannot
                # activate a new branch or modify prices on the strength of an old date.
                if book['asOf'] != day and not (
                        sid in previous and sid.startswith(SHUFERSAL+'|')
                        and {**old,'prices':None} == {**book,'prices':None}
                        and feed.unpack(before_books,old) == feed.unpack(after_books,book)):
                    raise ValueError('A new verification requires a current publication')

        # The packed barcode indexes may change even when every branch price is identical.
        old_rows = nightly.observations(before_books, 'retailer', today)
        new_rows = nightly.observations(after_books, 'retailer', today)
        evidence = {sid:audit[sid] for sid in after_books['stores']}
        removed = audit_changes(old_rows, new_rows, after_books, evidence)
        nightly.validate(old_rows, new_rows, 'retailer', retailer_audit=removed)
        if any(row[k] != v for k,v in nightly.summary(new_rows).items()):
            raise ValueError('Report totals or publication dates differ from the candidate')
        return verified - previous
    except (KeyError, TypeError, IndexError, AttributeError) as error:
        raise ValueError('Incomplete local recovery evidence') from error
