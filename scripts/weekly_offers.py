"""Bounded, exact branch evidence from the current complete weekly exports."""
from datetime import date
from zlib import crc32
from range_row_review import _decode

MAX_OFFERS = 250_000
MAX_PER_CODE = 8
CITY_ROUNDS = 4


def _retain_best(choices, key, choice):
    if key in choices:
        if choice > choices[key]:
            choices[key] = choice
        return
    if len(choices) == MAX_PER_CODE:
        worst = min(choices, key=choices.get)
        if choice <= choices[worst]:
            return
        del choices[worst]
    choices[key] = choice


class WeeklyOffers:
    def __init__(self, directory, assortment, regional, core, books, blocked, allowed):
        self.eligible = {row[0].lstrip("0") for row in assortment["rows"]} & allowed
        self.eligible.difference_update(row[0].lstrip("0") for row, _, _ in assortment.get("preserved", []))
        self.cities = {}
        self.known = set()
        self.core = core
        self.books = books
        self.regional = {store["id"].replace("/", "|"): store["prices"] for store in regional.get("stores", [])}
        self.choices = {}
        self.cells = {}
        self.mapped = {}
        self.extremes = {}
        for store in directory["stores"]:
            sid = store["id"]
            if store["status"] != "physical" or "retainedAsOf" in store or sid in blocked:
                continue
            self.cities[sid] = store.get("cityCode") or store.get("city") or sid
            lat, lon = store.get("lat"), store.get("lon")
            # Roughly 2 km cells affect priority only. The offer always belongs to the exact branch.
            if (store.get("coordinateSource") and type(lat) in (float, int) and type(lon) in (float, int)
                    and 29 < lat < 34 and 34 < lon < 36):
                self.cells[sid] = (self.cities[sid], int(lat * 50), int(lon * 50))
            self.known.update(self.saved(sid))
        self.store_order = {sid: i for i, sid in enumerate(self.cities)}

    def saved(self, sid):
        national = self.core["stores"].get(sid, [])
        book = self.books["stores"].get(sid, {})
        codes = {self.core["codes"][i].lstrip("0") for i in national[::3]}
        codes.update(self.books["codes"][i].lstrip("0") for i in book.get("prices", [])[::2])
        codes.update(code.lstrip("0") for code in self.regional.get(sid, {}))
        return codes

    def record(self, sid, prices, stamp):
        if sid not in self.cities:
            return {}
        eligible = {}
        city = self.cities[sid]
        skip = self.saved(sid)
        skip.update(code.lstrip("0") for code in self.books["stores"].get(sid, {}).get("withheld", {}))
        for code, amount in prices.items():
            if (type(amount) is not int or amount <= 0 or code not in self.eligible or code in skip or
                    not code.isascii() or not code.isdigit() or len(code) > 14):
                continue
            eligible[code] = amount
            # Rotate ties by barcode so a directory's first city does not monopolize coverage.
            choice = (stamp, crc32((sid + "|" + code).encode()), sid, amount)
            # Keep actual observations before city pruning. Range ties use directory order.
            if code not in self.extremes:
                self.extremes[code] = [choice, choice]
            else:
                low, high = self.extremes[code]
                if amount < low[3] or (amount == low[3] and self.store_order[sid] < self.store_order[low[2]]):
                    self.extremes[code][0] = choice
                if amount > high[3] or (amount == high[3] and self.store_order[sid] < self.store_order[high[2]]):
                    self.extremes[code][1] = choice
            _retain_best(self.choices.setdefault(code, {}), city, choice)
            if sid in self.cells:
                _retain_best(self.mapped.setdefault(code, {}), self.cells[sid], choice)
        return eligible

    def _rank(self, code, candidate):
        cities = sorted(self.choices[code].values(), reverse=True)
        first = cities[:CITY_ROUNDS]
        # Protect the first city rounds. Additional cells compete with remaining cities.
        areas = {self.cities[sid]: self.cells[sid] for _, _, sid, _ in first if sid in self.cells}
        extra = cities[CITY_ROUNDS:]
        for cell, choice in self.mapped.get(code, {}).items():
            if cell[0] in areas and cell != areas[cell[0]]:
                extra.append(choice)
        # A range can prioritize an observed quote, never supply a missing one.
        row = candidate["rows"].get(code) if candidate else None
        if row:
            for side, choice in enumerate(self.extremes[code]):
                stamp, _, sid, amount = choice
                if (amount == row[side] and sid == candidate["stores"][row[6+side]]
                        and candidate["dates"][row[3]] <= stamp <= candidate["dates"][row[4]]
                        and choice not in first):
                    first.append(choice)
        return (first + [q for q in sorted(extra, reverse=True) if q not in first])[:MAX_PER_CODE]

    def pack(self, candidate=None):
        order = sorted(self.choices, key=lambda code: (code in self.known, code))
        ranked = {code: self._rank(code, candidate) for code in order}
        selected = {}
        remaining = MAX_OFFERS
        for rank in range(MAX_PER_CODE):
            for code in order:
                if rank < len(ranked[code]):
                    selected.setdefault(code, []).append(ranked[code][rank])
                    remaining -= 1
                    if not remaining:
                        break
            if not remaining:
                break
        codes = sorted(selected)
        stores = {}
        for idx, code in enumerate(codes):
            for stamp, _, sid, amount in selected[code]:
                stores.setdefault(sid, []).extend((idx, amount, stamp))
        return {"codes": codes, "stores": stores}


def review_weekly_offers(candidate, issues, blocked):
    """Keep exact rows only for accepted ranges, never for retained estimates."""
    if "weeklyOffers" not in candidate:
        return
    payload = candidate["weeklyOffers"]
    codes, stores = payload["codes"], payload["stores"]
    if (not isinstance(codes, list) or not isinstance(stores, dict) or not codes or
            len(codes) > MAX_OFFERS or len(set(codes)) != len(codes)):
        raise ValueError("Invalid weekly offer index")
    rejected = {issue["code"] for issue in issues}
    keep = [code for code in codes if code not in rejected]
    indexes = {code: i for i, code in enumerate(keep)}
    physical = set(candidate["stores"]) - set(blocked) - {candidate.get("onlineStoreId")}
    complete = set(candidate["coverage"]["fullChainArchives"])
    dates = candidate["dates"]
    result = {}
    counts = [0] * len(keep)
    total = 0
    for sid, rows in stores.items():
        if (sid not in physical or sid.split("|")[0] not in complete or
                not isinstance(rows, list) or not rows or len(rows) % 3):
            raise ValueError("Invalid weekly branch")
        filtered = []
        previous = -1
        for pos in range(0, len(rows), 3):
            idx, amount, stamp = rows[pos:pos+3]
            if type(idx) is not int or not previous < idx < len(codes):
                raise ValueError("Invalid weekly offer identity")
            previous = idx
            code = codes[idx]
            if code in rejected:
                continue
            low, high, count, first, last, _, left, right = candidate["rows"][code]
            new_index = indexes[code]
            counts[new_index] += 1
            total += 1
            if (not code.isascii() or not code.isdigit() or code.startswith("0") or len(code) > 14 or
                    type(amount) is not int or not low <= amount <= high or
                    date.fromisoformat(stamp).isoformat() != stamp or not dates[first] <= stamp <= dates[last] or
                    candidate["stores"][left] not in physical or candidate["stores"][right] not in physical or
                    counts[new_index] > count or total > MAX_OFFERS):
                raise ValueError("Weekly offer outside accepted physical range")
            filtered.extend((new_index, amount, stamp))
        if filtered:
            result[sid] = filtered
    if not all(counts):
        raise ValueError("Unreferenced weekly barcode")
    if keep:
        candidate["weeklyOffers"] = {"codes": keep, "stores": result}
    else:
        del candidate["weeklyOffers"]


def isolated_offers(prior, candidate, blocked, today):
    """Validate branch evidence independently. Never expose the incomplete national candidate."""
    complete = set(candidate["coverage"]["fullChainArchives"])
    missing = set(prior["coverage"]["fullChainArchives"]) - complete
    if (not complete or not missing or missing != set(candidate["interruptedChains"]) or
            candidate["coverage"].get("sampledRowsByChain") or len(set(candidate["stores"])) != len(candidate["stores"])):
        raise ValueError("Inconsistent interrupted exports")
    issues = []
    bounds = {}
    prior_bounds = prior.get("weeklyOffers", {}).get("evidence", {}).get("rows", {})
    for code in candidate.get("weeklyOffers", {}).get("codes", []):
        row = candidate["rows"][code]
        try:
            online, first, last, left, right = _decode(candidate, row, today)
            if online or any(sid in blocked or sid.split("|")[0] not in complete for sid in (left,right)):
                raise ValueError("invalid_physical_scope")
            previous = prior["rows"].get(code)
            if previous and prior["stores"][previous[6]] != prior.get("onlineStoreId"):
                if last < prior["dates"][previous[4]]:
                    raise ValueError("date_regressed")
            if code in prior_bounds and last < prior_bounds[code][3]:
                raise ValueError("date_regressed")
        except ValueError as exc:
            issues.append({"code":code,"reason":str(exc),"action":"omitted"})
            continue
        bounds[code] = [row[0], row[1], first, last]
    review_weekly_offers(candidate, issues, blocked)
    if not candidate.get("weeklyOffers"):
        raise ValueError("No verified offers from complete exports")
    weekly = candidate["weeklyOffers"]
    weekly["evidence"] = {"fullChainArchives":sorted(complete), "rows":bounds}
    return weekly, issues
