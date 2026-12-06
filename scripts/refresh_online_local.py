"""Rebuild service-only options and matched regional online pricebooks from public retail sites.

Requires lxml. Run with --cache DIR to retain the underlying HTML, store data and price responses.
"""
import argparse
import gzip
import json
import re
import tempfile
from datetime import date
from pathlib import Path
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen

from lxml import html
from refresh_online_prices import fetch_store
from rami_checkout import retailer_snapshot
from refresh_snapshot import ROOT, read_featured, endpoint, load

# Each listed locality must appear under an enabled *delivery*, not pickup, area.
# Neighborhoods with ambiguous names are not inferred from an address.
FOCUS = {"בן עמי", "נהריה", "נתיב העשרה", "גן הדרום", "באר שבע", "אילת", "חיפה", "תל אביב-יפו"}
MERCHANTS = {
    "www.keshet-teamim.co.il": "קשת טעמים",
    "www.tivtaam.co.il": "טיב טעם",
    "www.mck.co.il": "מחסני השוק",
    "www.carrefour.co.il": "קרפור",
}
# Site picking hub -> reviewed transparency chain, pricebook id, exact directory name,
# subchain on prices, subchain in store directory. These namespaces are independent.
BOOKS = {
    ("www.keshet-teamim.co.il", 2585): ("cerberus:keshet","116",'ממ"ר קרית חיים',"1","1"),
    ("www.keshet-teamim.co.il", 2725): ("cerberus:keshet","120",'ממ"ר פתח תקווה',"1","1"),
    ("www.tivtaam.co.il", 937): ("cerberus:tivtaam","503","ליקוט טיב טעם אשדוד","0","1"),
    ("www.tivtaam.co.il", 939): ("cerberus:tivtaam","515","ליקוט טיב באר שבע","0","1"),
    ("www.tivtaam.co.il", 1841): ("cerberus:tivtaam","512","ליקוט טיב טעם קריות","0","1"),
    ("www.mck.co.il", 1650): ("laib:mshuk","96","96 אינטרנט אילת","1","1"),
}


def fetch(url, cachefile):
    if cachefile.exists():
        return cachefile.read_text()
    with urlopen(Request(url, headers={"User-Agent":"Mozilla/5.0 (compatible; SalMekomi/1.0)"}),timeout=30) as response:
        body = response.read()
    if body.startswith(b"\x1f\x8b"):
        body = gzip.decompress(body)
    text = body.decode()
    cachefile.write_text(text)
    return text


def city_label(value):
    value = re.sub(r"\s*[-־]\s*", "-", " ".join(value.split()))
    if value in ("תל אביב", "תל אביב יפו"): return "תל אביב-יפו"
    if value == "נהרייה": return "נהריה"
    return value


def public_checkout(domain, cache):
    home = "https://"+domain+"/"
    tree = html.fromstring(fetch(home,cache/(domain+".sp")))
    links = [src for src in tree.xpath("//script/@src") if urlparse(src).hostname == "htmlcache.blob.core.windows.net"
             and re.fullmatch(r"/html-production-env/r-\d+/desktop/multi-(true|false)/data\.js",urlparse(src).path)]
    if len(links) != 1:
        raise ValueError("Could not identify public checkout data for "+domain)
    raw = fetch(links[0],cache/(domain+".sp-data"))
    config = json.JSONDecoder().raw_decode(raw.split("frontendData: ",1)[1])[0]
    current = [r for r in config["retailers"] if r["id"] == config["rid"]]
    if len(current) != 1:
        raise ValueError("Ambiguous checkout retailer "+domain)
    return home, links[0],current[0]["branches"]


def merchant_sources(cache, codes, stamp):
    books,providers,evidence = [],[],[]
    for domain, name in MERCHANTS.items():
        home,asset,branches = public_checkout(domain,cache)
        unpriced = set()
        for branch in branches:
            if (not branch.get("isOnline") or branch.get("isDisabled") or branch.get("isInstitutional")
                    or not branch.get("areas")):
                continue
            areas = {}
            for area in branch["areas"]:
                if area.get("deliveryTypeId") != 1: continue
                for alias in area.get("names",[]):
                    city = city_label(alias["name"])
                    if city in FOCUS: areas[city] = area["name"]
            if not areas: continue
            definition = BOOKS.get((domain,branch["id"]))
            evidence.append({"merchant":name,"sourceUrl":asset,"orderUrl":home,"checkoutStoreId":branch["id"],
                             "checkoutStoreName":branch["name"],"deliveryLabels":areas,"pricebook":definition[1] if definition else None})
            if not definition:
                unpriced.update(areas)
                continue
            chain,sid,published,sub,directory_sub = definition
            data = {"chainId":chain,"subChainId":sub,"storeId":sid,"directorySubChainId":directory_sub,
                    "publishedStoreName":published,"checkoutStoreId":branch["id"],"name":name+" · "+branch["name"],"chain":name,
                    "cities":sorted(areas),"coverageUrl":home,"checkoutSourceUrl":asset,"orderUrl":home,"verifiedAt":stamp,
                    "priceSourceUrl":"https://www.over.org.il/api/prices/store/"+chain+"/"+sid,
                    "pricebookScope":"fulfillment","minimumAgorot":None,"deliveryFeeAgorot":None,"addressConfirmationRequired":True,
                    "deliveryNote":"היישוב משויך למוקד הליקוט בבחירת המשלוח באתר הרשת. חלון משלוח, כתובת ועלויות נקבעים בקופה."}
            if sub != directory_sub:
                # The table explicitly records both branch identity and dataset. Guard against a
                # same-number unrelated branch or a change of either declared namespace.
                page = load(endpoint("table/prices_stores",chain=chain,store_id=sid,limit=100),cache)
                rows=[r for r in page["rows"] if r["chain"]==chain and str(r["store_id"])==sid]
                market=load(endpoint("table/prices_market",chain=chain,store_id=sid,item_code=",".join(codes[:32]),current="true",limit=1000),cache)["rows"]
                if (page["has_more"] or len(rows)!=1 or rows[0]["sub_chain_id"]!=directory_sub or not market or
                    any(r["chain"]!=chain or r["store_id"]!=sid or r["store_name"]!=published or r["sub_chain_id"]!=sub
                        or r["dataset_id"]!=rows[0]["dataset_id"] for r in market)):
                    raise ValueError("Unconfirmed price namespace for "+published)
            book = fetch_store(data,codes,cache)
            if not book["prices"]: raise ValueError("No matched product prices for "+published)
            books.append(book)
        # A chain with both a comparable book and another checkout hub can be visited from
        # the comparison itself. Avoid duplicate checkout links covering the same city.
        unpriced -= {c for b in books if b["chain"]==name for c in b["cities"]}
        if unpriced:
            providers.append({"id":domain.split(".")[1],"name":name,"category":"סופרמרקט","cities":sorted(unpriced),
                              "orderUrl":home,"coverageUrl":home,"coverageNote":"בחירת אזור המשלוח באתר הרשת כוללת את היישוב. זמינות לכתובת ודמי משלוח נקבעים בקופה.","verifiedAt":stamp})
    return books,providers,evidence


def rami_guest(cache, stamp):
    # Public delivery form city selection, without an account/address, saved request or order.
    city = "נתיב העשרה"
    home = "https://www.rami-levy.co.il/he/online/market"
    city_url = "https://www.rami-levy.co.il/api/address-autocomplete/city?"+urlencode({"q":city})
    autocomplete = json.loads(fetch(city_url,cache/"rami-guest-city.json"))
    exact = [row["city_id"] for row in autocomplete.get("data",[]) if row["city_name"]==city]
    if len(exact)!=1: raise ValueError("Rami Levy town selector changed")
    url = "https://www-api.rami-levy.co.il/api/v2/site/supply/get-supply-date"
    path=cache/("ram-"+str(exact[0])+".json")
    payload={"only_area_availability":False,"city_id":exact[0],"showStreet":1,"user_id":None,
             "name":None,"email":None,"is_save_request":False}
    if not path.exists():
        request=Request(url,data=json.dumps(payload).encode(),headers={"User-Agent":"Mozilla/5.0","Content-Type":"application/json",
                        "Origin":"https://www.rami-levy.co.il","Referer":"https://www.rami-levy.co.il/"})
        with urlopen(request,timeout=30) as result:
            path.write_bytes(result.read())
    response=json.loads(path.read_text())
    times=[{"date":day,"storeId":slot["storeId"],"from":slot["fromHour"],"to":slot["toHour"],
            "observedFeeShekels":slot.get("deliveryCost")} for day, slots in (response.get("data") or {}).items()
           for slot in slots if slot.get("active") and day>=stamp]
    if not times:
        return None, {"merchant":"רמי לוי","city":city,"pricebook":None,"observedSlots":[],"observedAt":stamp}
    record={"id":"rami-levy-guest","name":"רמי לוי באינטרנט","category":"סופרמרקט","cities":[city],
            "orderUrl":home,"coverageUrl":home,"verifiedAt":stamp,
            "coverageNote":"טופס המשלוחים של רמי לוי הציג מועדי אספקה ליישוב. המחיר הסופי, חלון המשלוח והכתובת מאושרים אצל הרשת."}
    proof={"merchant":"רמי לוי","city":city,"sourceUrl":url,"orderUrl":home,"request":payload,"cityLookupUrl":city_url,
           "observedAt":stamp,"observedSlots":times,"pricebook":None}
    return record,proof


def published_terms(cache,stamp):
    shlomit="https://www.shlomit-market.co.il/shipping-policy/"
    root=html.fromstring(fetch(shlomit,cache/"shlomit.merchant"))
    fees={}
    for ul in root.xpath('//div[@class="sm-shipping-areas"]/ul'):
        fee=None
        for li in ul.xpath('./li'):
            text=" ".join(li.text_content().split())
            value=re.fullmatch(r"(\d+) ₪",text)
            if value:
                fee=int(value[1])*100
            elif fee is not None:
                fees[text]=fee
    if not fees or not re.search(r"מינימום הזמנה למשלוח:\s*100\s*₪",root.text_content()):
        raise ValueError("Shlomit policy needs review")
    salsela="https://salsela.co.il/delivery"
    page=html.fromstring(fetch(salsela,cache/"salsela.merchant"))
    maximum={}
    for el in page.xpath('//*[@data-city]'):
        amount=el.xpath('.//bdi/text()')
        if amount and re.fullmatch(r"\d+\s*₪",amount[0].strip()):
            maximum[el.get("data-city")]=int(amount[0].split()[0])*100
    if "נתיב העשרה" not in maximum or "המחיר המרבי לכל יישוב" not in page.text_content():
        raise ValueError("Fruit delivery policy needs review")
    return [
        {"id":"shlomit-market","name":"שלומית מרקט","category":"סופרמרקט","orderUrl":"https://www.shlomit-market.co.il/",
         "coverageUrl":shlomit,"minimumAgorot":10000,"feesByCity":fees,"cities":list(fees),"verifiedAt":stamp,
         "coverageNote":"היישוב מופיע במחירון המשלוחים. המינימום ודמי המשלוח נבדקים בקופה. תיאום חריג עשוי לשנות את דמי המשלוח."},
        {"id":"salsela","name":"הסלסילה שלי","category":"מגשי פירות","orderUrl":"https://salsela.co.il/",
         "coverageUrl":salsela,"maxFeesByCity":maximum,"cities":list(maximum),"verifiedAt":stamp,
         "coverageNote":"החנות מציעה מגשי פירות. האספקה כפופה לאישור כתובת אצל החנות."},
    ]


def write(path, value):
    with tempfile.NamedTemporaryFile("w",dir=path.parent,delete=False) as f:
        json.dump(value,f,ensure_ascii=False,separators=(",",":")); f.write("\n")
        temp=Path(f.name)
    temp.chmod(0o644); temp.replace(path)


def main(cache):
    stamp=date.today().isoformat()
    books, providers, evidence=merchant_sources(cache,[p["id"] for p in read_featured()],stamp)
    if len(books)!=len(BOOKS): raise ValueError("Missing reviewed regional pricebook")
    terms=published_terms(cache,stamp)
    guests=json.loads((ROOT/"scripts/online-guest-checks.json").read_text())["providers"]
    rami,proof=rami_guest(cache,stamp)
    if rami:
        guests=guests+[rami]
        snapshot, observations=retailer_snapshot(rami,proof,{p["id"] for p in read_featured()},cache)
        if snapshot:
            books.append(snapshot)
            evidence.append(observations)
    evidence.append(proof)
    dest=ROOT/"dist/data"
    config=json.loads((dest/"online-stores.json").read_text())
    config["stores"]=[b for b in config["stores"] if b.get("pricebookScope") not in ("fulfillment","checkout-snapshot")]+books
    write(dest/"online-local.json",{"providers":[*guests,terms[0],*providers,terms[1]],"evidence":evidence})
    write(dest/"online-stores.json",config)
    print("Regional pricebooks:",[(b["name"],b["storeId"],b["asOf"],len(b["prices"])) for b in books])
    print("Direct merchants:",[p["name"] for p in terms+providers])


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--cache",type=Path)
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        cache=args.cache or Path(temp)
        cache.mkdir(parents=True,exist_ok=True)
        main(cache)
