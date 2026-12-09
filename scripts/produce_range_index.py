"""Rebuild only weighed-product rows from the accepted branch observations (offline)."""
from collections import defaultdict
from copy import deepcopy
from datetime import date, timedelta


def rebuild_produce_ranges(index, produce, directory, today):
    result = deepcopy(index)
    rows, stores, dates = result['rows'], result['stores'], result['dates']
    if len(stores) != len(set(stores)) or len(dates) != len(set(dates)):
        raise ValueError('Duplicate range store or date index')
    physical = {s['id'] for s in directory['stores'] if s['status'] == 'physical'}
    if result.get('onlineStoreId') in physical:
        raise ValueError('Online store cannot be physical')
    first = today - timedelta(days=29)
    quotes = defaultdict(list)
    for sid, items in produce['stores'].items():
        if sid not in physical:
            continue
        for key, item in items.items():
            stamp = item['date']
            day = date.fromisoformat(stamp)
            amount, code = item['agorot'], str(item['code'])
            if (not key.startswith('produce:') or stamp != day.isoformat() or day > today
                    or type(amount) is not int or amount <= 0 or not code.isascii() or not code.isdigit()
                    or not item['sourceUrl'].startswith('https://')):
                raise ValueError('Invalid weighed price observation')
            if day >= first:
                quotes[key].append((sid, amount, stamp, code))
    # Do not change package row references. Append new dictionary entries only.
    used = {q[0] for values in quotes.values() for q in values}
    stores.extend(sorted(used - set(stores)))
    store_idx = {sid: i for i, sid in enumerate(stores)}
    for key in list(rows):
        if key.startswith('produce:'):
            del rows[key]
    date_idx = {stamp: i for i, stamp in enumerate(dates)}
    def index_date(stamp):
        if stamp not in date_idx:
            date_idx[stamp] = len(dates)
            dates.append(stamp)
        return date_idx[stamp]
    for key, values in sorted(quotes.items()):
        low = min(values, key=lambda q: (q[1], store_idx[q[0]]))
        high = min(values, key=lambda q: (-q[1], store_idx[q[0]]))
        oldest = min(q[2] for q in values)
        latest = max(q[2] for q in values)
        rows[key] = [low[1], high[1], len(values), index_date(oldest), index_date(latest),
                     len({q[0].split('|')[0] for q in values}), store_idx[low[0]], store_idx[high[0]], low[3], high[3]]
    coverage = result['coverage']
    coverage.update(produceGeneratedOn=today.isoformat(), produceFirstEligibleDate=first.isoformat(),
                    pricedProduce=len(quotes), produceBranches=len(used),
                    observations=sum(row[2] for row in rows.values()))
    # The combined branch union is only known at the weekly archive rebuild.
    # Keep its existing count with its original measurement date, not today's date.
    coverage.setdefault('branchesAsOf', coverage['generatedOn'])
    return result
