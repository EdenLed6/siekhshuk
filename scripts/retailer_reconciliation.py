"""Offline checks for full branch publications. A missing offer is not proof of stock status."""
from datetime import date
from decimal import Decimal, InvalidOperation
import re


def canonical(code):
    if not re.fullmatch(r'\d{7,8}|\d{11,14}',code or ''):return None
    if len(code) in (7,11):code='0'+code
    if (not code.strip('0') or (len(code)>=12 and 20<=int(code.zfill(14)[1:3])<=29) or
        sum(int(c)*(3 if i%2 else 1) for i,c in enumerate(reversed(code)))%10): return None
    return code.lstrip('0')


def parse_items(root, previous, held=None):
    prices, flags, conflicts = {}, {}, set()
    unrecognized = raw = 0
    for item in root.iter('Item'):
        raw += 1
        code = canonical(item.findtext('ItemCode'))
        if not code:
            unrecognized += 1
            continue
        reasons = flags.setdefault(code, set())
        if item.findtext('bIsWeighted') != '0':
            reasons.add('weighted_or_unknown_unit')
            continue
        if (item.findtext('ItemStatus') or '').strip() == '0':
            reasons.add('explicitly_inactive')
            continue
        try:
            amount = Decimal(item.findtext('ItemPrice')) * 100
        except (InvalidOperation, TypeError, ArithmeticError):
            reasons.add('invalid_price')
            continue
        if not amount.is_finite() or amount <= 0 or amount > 2**53-1 or amount != int(amount):
            reasons.add('invalid_price')
            continue
        if code in prices and prices[code] != int(amount):
            conflicts.add(code)
        prices[code] = int(amount)
    for code in conflicts:
        flags[code].add('conflicting_prices')
        prices.pop(code)
    baseline = {**(held or {}), **previous}
    for code in baseline.keys() & prices.keys():
        # Quarantine moves beyond a factor of five for review in either direction.
        if max(baseline[code], prices[code]) > 5 * min(baseline[code], prices[code]):
            flags[code].add('price_outlier')
            prices.pop(code)
    missing = {code: sorted(flags.get(code) or {'absent_or_unparseable'})
               for code in sorted(previous.keys() - prices.keys())}
    return prices, {'rawRows':raw, 'unrecognizedRows':unrecognized, 'missing':missing,
                    'mixedStatusCodes':sorted(c for c in prices if 'explicitly_inactive' in flags[c]),
                    'added':sorted(prices.keys() - previous.keys()),
                    'rejected':{c:sorted(v) for c,v in flags.items() if v and c not in prices}}


def reconcile_items(root, previous, held):
    prices, report = parse_items(root, previous, held)
    # A quarantined observation must not qualify as a first sighting on the next run.
    baseline = {**held, **previous}
    blocked = {code:amount for code,amount in baseline.items() if code not in prices}
    return prices, blocked, report


def check_branch(previous, prices, prior_date, stamp, today):
    if not prices or len(previous.keys() & prices.keys()) * 5 < len(previous) * 4:
        raise ValueError('Incomplete branch publication')
    if date.fromisoformat(stamp) > today or (prior_date and stamp < prior_date):
        raise ValueError('Invalid branch publication date')


def audit_changes(old, new, candidate, audit):
    """Prove every change is covered by the diagnostics of the same branch file."""
    stores = candidate['stores']
    if set(stores) != set(audit) or set(stores) != {s for s,_ in new} or {s for s,_ in old} - stores.keys():
        raise ValueError('Incomplete retailer audit')
    for sid, book in stores.items():
        before = {c:v for (s,c),v in old.items() if s == sid}
        after = {c:v for (s,c),v in new.items() if s == sid}
        entry = audit[sid]
        if entry['status'] in ('retained','reused'):
            if not before or before != after:
                raise ValueError('Retained branch changed')
            continue
        removed = before.keys() - after.keys()
        withheld = book.get('withheld',{})
        baseline = book.get('reviewBaseline',{})
        if (entry['status'] != 'accepted' or not re.fullmatch('[a-f0-9]{64}',entry['sha256'])
                or entry['file'] != book['file'] or entry['asOf'] != book['asOf']
                or set(entry['missing']) != removed or set(entry['added']) != after.keys() - before.keys()
                or len(before.keys() & after.keys()) * 5 < len(before) * 4
                or withheld.keys() & after.keys() or baseline.keys() - withheld.keys()
                or any(not entry['missing'][c] or withheld.get(c) != book['asOf']
                       or baseline.get(c) != before[c][0] for c in removed)):
            raise ValueError('Unverified retailer changes')
    return old.keys() - new.keys()
