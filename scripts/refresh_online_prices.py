"""Refresh the 28 starter products in the verified delivery pricebooks."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import tempfile
from refresh_snapshot import ROOT, TRANSPORT_ERRORS, agorot, endpoint, load, read_featured, transport_reason


class EmptyPricebook(ValueError):
    """The retailer directory still lists this venue, but its full pricebook has no rows."""


def fetch_store(store, codes, cache):
    chain, store_id, sub = store["chainId"], store["storeId"], store["subChainId"]
    branch_list = load(endpoint("stores", chains=chain, limit=1000), cache)
    directory_sub = store.get("directorySubChainId", sub)
    matches = [r for r in branch_list["stores"] if r["chain"] == chain and str(r["store_id"]) == store_id]
    if (branch_list["truncated"] or len(matches) != 1 or str(matches[0]["sub_chain_id"]) != directory_sub
            or str(matches[0]["store_type"]) != "2"
            or (store.get("publishedStoreName") and matches[0]["store_name"] != store["publishedStoreName"])):
        raise ValueError("Could not confirm online directory identity: " + chain + "/" + store_id)
    prices, dates, counts = {}, set(), Counter()
    for start in range(0, len(codes), 32):
        batch = codes[start:start + 32]
        url = endpoint("table/prices_market", chain=chain, store_id=store_id,
                       item_code=",".join(batch), current="true", limit=1000)
        page = load(url, cache)
        if page["has_more"]:
            raise ValueError("Unexpected price row truncation")
        for r in page["rows"]:
            code = r["item_code_bare"]
            if (r["chain"] != chain or str(r["sub_chain_id"]) != sub or str(r["store_id"]) != store_id
                    or code not in batch or not r["is_current"] or str(r["is_weighted"]) != "0"
                    or str(r["item_status"]) == "0" or r["item_price"] is None):
                continue
            amount = agorot(r["item_price"])
            if amount is None:
                continue
            counts[code] += 1
            prices[code] = amount
            dates.add(r["as_of"])
    if not prices:
        book = load(endpoint(f"store/{chain}/{store_id}", limit=1), cache)
        if book.get("chain") != chain or str(book.get("store_id")) != store_id or not isinstance(book.get("items"), list):
            raise ValueError("Could not verify empty preview for " + chain + "/" + store_id)
        if not book["items"]:
            raise EmptyPricebook(chain + "/" + store_id)
        if not book.get("as_of"):
            raise ValueError("Unknown pricebook date for " + chain + "/" + store_id)
        return dict(store, asOf=book["as_of"], prices={})
    if len(dates) != 1 or None in dates:
        raise ValueError("Cannot confirm a single pricebook date: " + chain + "/" + store_id)
    unique_prices = {code: price for code, price in prices.items() if counts[code] == 1}
    return dict(store, asOf=dates.pop(), prices=unique_prices)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--review',type=Path)
    review = parser.parse_args().review
    codes = [p["id"] for p in read_featured()]
    path = ROOT / "dist/data/online-stores.json"
    config = json.loads(path.read_text())
    with tempfile.TemporaryDirectory() as temp, ThreadPoolExecutor(max_workers=3) as pool:
        def collect(store):
            if store.get("pricebookScope") == "checkout-snapshot":
                return store, None
            try:
                return fetch_store(store, codes, Path(temp)), None
            except TRANSPORT_ERRORS as error:
                if not review:
                    raise
                return store, transport_reason(error)
            except (ValueError, ArithmeticError) as error:
                if not review:
                    raise
                return store, type(error).__name__
        results = list(pool.map(collect, config["stores"]))
        config["stores"] = [store for store,_ in results]
        if review:
            failures = {"|".join(str(s[k]) for k in ("chainId","subChainId","storeId")):reason
                        for s,reason in results if reason}
            review.write_text(json.dumps(failures))
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as stream:
        json.dump(config, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
        tmp = Path(stream.name)
    tmp.chmod(0o644)
    tmp.replace(path)
    print([(s["chain"], s["storeId"], s["asOf"], len(s["prices"])) for s in config["stores"]])

if __name__ == "__main__":
    main()
