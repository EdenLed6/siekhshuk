"""Private selected-front inspection. No customer requests and no raw upload substitution."""
import hashlib
import io
import json
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

AWS = "openfoodfacts-images.s3.eu-west-3.amazonaws.com"
LICENSE = "https://creativecommons.org/licenses/by-sa/3.0/"
LIMIT = 5 * 1024 * 1024
AGENT = "ChicShuk-private-review/1.0 (https://chicshuk.net/; chic.shuk.inquiries@gmail.com)"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def selected(row):
    images = row.get("images") or {}
    if isinstance(images, str):
        images = json.loads(images)
    if isinstance(images, list):
        images = {str(x["key"]): x for x in images if isinstance(x, dict) and x.get("key")}
    if not isinstance(images, dict):
        return None
    code = row["code"]
    if not re.fullmatch(r"(?:\d{8}|\d{12,14})", code, re.ASCII):
        return None
    code = code.zfill(13)
    folder = "/".join([code[:3], code[3:6], code[6:9], code[9:]])
    for key in sorted(images, key=lambda k: (k != "front_he", k != "front_en", k)):
        if not re.fullmatch(r"front_[a-z]{2}", key):
            continue
        data = images[key]
        if not isinstance(data, dict):
            continue
        img, rev = [str(data.get(k) or "") for k in ("imgid", "rev")]
        if not all(re.fullmatch(r"[1-9][0-9]{0,10}", n) for n in (img, rev)):
            continue
        if not isinstance(images.get(img), dict) or not images[img]:
            continue
        original = f"https://{AWS}/data/{folder}/{img}.jpg"
        return dict(id=f"{key}-{img}-{rev}", revision=rev, language=key[6:], imageId=img,
                    crop={k: data.get(k) for k in ("x1", "y1", "x2", "y2", "angle", "geometry", "normalize", "white_magic")},
                    original=original, url=f"https://{AWS}/data/{folder}/{key}.{rev}.400.jpg")


def validate_url(url, *, original=False):
    u = urlsplit(url)
    origin = {AWS: "/data/", "images.openfoodfacts.org": "/images/products/"}
    leaf = r"[1-9][0-9]*\.jpg" if original else r"front_[a-z]{2}\.[1-9][0-9]*\.400\.jpg"
    if (u.scheme != "https" or u.netloc not in origin or u.query or u.fragment or
            not re.fullmatch(origin[u.netloc] + r"(?:[0-9]{3}/){3}[0-9]{4,5}/" + leaf, u.path)):
        raise ValueError("Unexpected image origin or non-selected front")


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        validate_url(newurl)
        if newurl != req.full_url:
            raise ValueError("Redirect changes selected identity")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def decode(raw, fixture=False, original=False):
    from PIL import Image
    if not 0 < len(raw) <= LIMIT:
        raise ValueError("Invalid image byte size")
    with Image.open(io.BytesIO(raw), formats=["WEBP" if fixture else "JPEG"]) as im:
        w, h = im.size
        if w*h > (24_000_000 if original else 4_000_000) or not fixture and not original and (max(w, h) < 320 or min(w, h) < 90 or max(w, h) > 5*min(w, h)):
            raise ValueError("Review resolution or crop")
        im.load()
        return im.convert("RGBA" if fixture else "RGB")


def fetch_image(url, directory, opener=None, *, original=False):
    validate_url(url, original=original)
    key = sha(url.encode())
    path = Path(directory) / key
    receipt = path.with_suffix(".sha256")
    if path.exists() and receipt.exists():
        if path.stat().st_size > LIMIT:
            raise ValueError("File too large")
        raw = path.read_bytes()
        if sha(raw) != receipt.read_text():
            raise ValueError("Corrupt cache")
        decode(raw, original=original)
        return raw
    opener = opener or urllib.request.build_opener(SafeRedirect())
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "image/jpeg"})
            with opener.open(request, timeout=15) as r:
                validate_url(r.geturl(), original=original)
                kind = r.headers.get_content_type()
                binary_upload = original and urlsplit(url).netloc == AWS and kind == "application/octet-stream"
                if r.geturl() != url or r.status != 200 or not (kind == "image/jpeg" or binary_upload):
                    raise ValueError("Not the requested JPEG")
                if int(r.headers.get("Content-Length", 0)) > LIMIT:
                    raise ValueError("Too large")
                raw = r.read(LIMIT+1)
            if not raw.startswith(b"\xff\xd8\xff"):
                raise ValueError("Missing JPEG signature")
            decode(raw, original=original)
            path.parent.mkdir(exist_ok=True, mode=0o700)
            path.write_bytes(raw)
            receipt.write_text(sha(raw))
            return raw
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt == 2 or isinstance(e, urllib.error.HTTPError) and (
                    e.code not in (500, 502, 503, 504) or e.headers.get("Retry-After")):
                raise
            time.sleep(2**attempt)


def inspect_selected(info, directory):
    """One reviewer request. Verify the linked original separately from the exact selected edit."""
    raw = fetch_image(info["original"], directory, original=True)
    # OFF's AWS mirror distributes raw uploads. The selected edit can have a different crop.
    url = info["url"].replace(f"https://{AWS}/data/", "https://images.openfoodfacts.org/images/products/")
    selected_image = fetch_image(url, directory)
    return dict(url=url, sha256=sha(selected_image), uploadHash=sha(raw), original=info["original"])


def derivatives(raw, fixture=False):
    """Keep proportions and the entire selected canvas. No label or watermark editing."""
    from PIL import Image
    im = decode(raw, fixture)
    sizes = []
    for bound in (400, 144):
        view = im.copy()
        view.thumbnail((bound, bound), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        view.save(buf, "WEBP", quality=88, method=4)
        sizes.append(buf.getvalue())
    return im.size, sizes
