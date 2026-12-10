"""Inspect public HTML link metadata. Never follow price or catalog destinations."""
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import urllib.error
from urllib.parse import urljoin,urlparse
import urllib.request

pages={
    "competition":"https://www.gov.il/he/pages/bigretailerslist2025up",
    "consumer":"https://www.gov.il/he/departments/legalInfo/cpfta_prices_regulations",
    "retailer":"https://booomisrael.co.il/",
    "directory":"https://easy.co.il/en/page/10100257",
}
allowed={"www.gov.il","booomisrael.co.il","www.booomisrael.co.il","easy.co.il","www.easy.co.il"}
class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        uri=urlparse(newurl)
        if uri.scheme!="https" or uri.hostname not in allowed or re.search(r"\.(gz|zip|xml|csv|pdf)$",uri.path,re.I):
            raise ValueError("Redirect left the allowed HTML pages")
        return super().redirect_request(req,fp,code,msg,headers,newurl)

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links=[]
        self.current=None
        self.text=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag in ("a","button"):
            self.current={"tag":tag,"href":a.get("href"),"text":a.get("aria-label",""),"attributes":a}
    def handle_data(self,data):
        self.text.append(data)
        if self.current is not None:self.current["text"]+=" "+data
    def handle_endtag(self,tag):
        if self.current and self.current["tag"]==tag:
            self.current["text"]=" ".join(self.current["text"].split())
            self.links.append(self.current)
            self.current=None

match=re.compile(r"514848209|booom|אמיר\s+ואלי\s+להב|שקיפות מחירים|קבצי מחירים|מחירון|price.?list|pricefull|publishedprices|laibcatalog",re.I)
opener=urllib.request.build_opener(SafeRedirect())
out={}
for label,url in pages.items():
    try:
        request=urllib.request.Request(url,headers={"Accept":"text/html","User-Agent":"Mozilla/5.0"})
        with opener.open(request,timeout=15) as response:
            if response.headers.get_content_type()!="text/html":
                raise ValueError("Expected HTML only")
            raw=response.read(4*1024*1024+1)
            final=response.geturl()
        if len(raw)>4*1024*1024:raise ValueError("HTML size bound exceeded")
        data=raw.decode("utf-8",errors="replace")
        parsed=Links()
        parsed.feed(data)
        links=[{"label":a["text"],"target":urljoin(final,a["href"]) if a["href"] else None,
                "dataAttributes":{k:v for k,v in a["attributes"].items() if k.startswith("data-")}}
               for a in parsed.links if match.search(str(a))]
        contexts=[]
        if label=="directory":
            for found in list(re.finditer(r"Price List|priceList|price_list|מחירון",html.unescape(data),re.I))[:8]:
                contexts.append(html.unescape(data)[max(0,found.start()-180):found.end()+140])
        out[label]={"status":"read","url":final,"links":links[:45],
                    "hasCompany":bool(re.search(r"514848209|אמיר\s+ואלי\s+להב"," ".join(parsed.text))),
                    "hasRetailerListAnchor":any("קמעונאי גדול" in t for t in parsed.text),
                    "textContexts":contexts}
    except (urllib.error.URLError,TimeoutError,ValueError) as e:
        out[label]={"status":"unavailable","url":url,"reason":str(e)}
Path(sys.argv[1]).write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
for label,value in out.items():
    print("PUBLIC_LINKS",label,json.dumps(value,ensure_ascii=False))
