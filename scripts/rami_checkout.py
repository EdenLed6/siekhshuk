"""A dated checkout basket sample for the fulfillment id the retailer itself quotes."""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import json
from urllib.request import Request,urlopen

SEARCHES = ("חלב","במבה","ביסלי","ספגטי","פתיתים","קוטג","סוגת","גבינה לבנה","לחם אחיד","קוקה קולה",
            "דנונה","טחינה","קפה נמס","ויסוצקי","חומוס","בייגלה","שמן קנולה","קורנפלקס","שוקולד פרה",
            "שוופס","לחמית","קוסקוס","קפה טורקי","עמק")
URL = "https://www.rami-levy.co.il/api/catalog?"


def retailer_snapshot(provider, availability, codes, cache):
    hubs={slot["storeId"] for slot in availability["observedSlots"]}
    if len(hubs)!=1: return None, {}
    hub=hubs.pop()

    def category(query):
        path=cache/(f"checkout-{hub}-"+query+".json")
        if not path.exists():
            payload={"store":hub,"q":query,"from":0,"size":50}
            req=Request(URL,data=json.dumps(payload).encode(),headers={"User-Agent":"Mozilla/5.0","Content-Type":"application/json",
                        "Origin":"https://www.rami-levy.co.il","Referer":provider["orderUrl"],"uid":"0"})
            with urlopen(req,timeout=30) as resp: path.write_bytes(resp.read())
        result=json.loads(path.read_text())
        if result.get("status")!=200 or not isinstance(result.get("data"),list):
            raise ValueError("Unknown Rami catalog response")
        return query, result["data"]

    evidence={}
    rejected=set()
    with ThreadPoolExecutor(max_workers=3) as pool:
        for query,items in pool.map(category,SEARCHES):
            for row in items:
                code=str(row.get("barcode"))
                prop=row.get("prop") or {}
                if (code not in codes or hub not in (row.get("available_in") or []) or row.get("multiplication")!=1
                        or prop.get("by_kilo")!=0 or prop.get("sw_shakil")!=0 or not (row.get("price") or {}).get("price")):
                    continue
                amount=Decimal(str(row["price"]["price"]))*100
                if not amount.is_finite() or amount<=0 or amount!=int(amount): continue
                previous=evidence.get(code)
                if previous and (previous["agorot"]!=int(amount) or previous["catalogueId"]!=row["id"]):
                    rejected.add(code)
                else:
                    evidence[code]={"query":query,"catalogueId":row["id"],"name":row["name"],"agorot":int(amount)}
    for code in rejected: evidence.pop(code,None)
    if not evidence: return None,{}
    book={"chainId":"rami-checkout","subChainId":"online","storeId":str(hub),"chain":"רמי לוי","name":"רמי לוי באינטרנט",
          "cities":provider["cities"],"pricebookScope":"checkout-snapshot","directProviderId":provider["id"],
          "orderUrl":provider["orderUrl"],"coverageUrl":provider["coverageUrl"],"priceSourceUrl":provider["orderUrl"],
          "verifiedAt":availability["observedAt"],"asOf":availability["observedAt"],"deliveryFeeAgorot":None,"minimumAgorot":None,
          "addressConfirmationRequired":True,"additionalFeesUnknown":True,
          "deliveryNote":"מחירי המוצרים תועדו בחנות רמי לוי למוקד המשלוח ששויך ליישוב. חלון אספקה ותשלום סופי מאושרים בקופה.",
          "prices":{code:row["agorot"] for code,row in evidence.items()},
          "priceSourceUrls":{code:provider["orderUrl"]+"?item="+code for code in evidence}}
    proof={"merchant":provider["name"],"sourceUrl":URL,"checkoutStoreId":hub,"checkedAt":availability["observedAt"],"observations":evidence}
    return book,proof
