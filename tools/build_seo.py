#!/usr/bin/env python3
"""SantalSabad SEO builder.

words.csv badalne ke baad ise chalaiye:
    python tools/build_seo.py

Ye banata hai:
  wd/<xx>.json   har shabd ka poora data, chhote tukdon (shards) mein
  wd/slugs.json  shabd -> page ka naam (slug)
  sitemap.xml    sabhi shabd pages ke saath

Shabd ke pages (/w/<slug>.html) Cloudflare Pages Function
functions/w/[slug].js in shards se banata hai, isliye har shabd ki
alag HTML file nahi chahiye (Cloudflare ki 20,000 file limit se bache rehte hain).
"""
import csv, json, os, re, unicodedata, html
from collections import OrderedDict, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://santalsabad.pages.dev"


# Ol Chiki lipi hata di gayi hai: koi bhi U+1C50-U+1C7F akshar data mein nahi aana chahiye
NO_SCRIPT = re.compile("[\u1c50-\u1c7f]+")


def clean(s):
    s = (s or "").strip()
    if not NO_SCRIPT.search(s):
        return s
    s = NO_SCRIPT.sub("", s)
    s = re.sub(r",\s*\(", " (", s)
    s = re.sub(r",\s*$", "", s)
    return re.sub(r"\s{2,}", " ", s).strip()


def key(s):
    return (s or "").lower().replace("\u2019", "'").replace("`", "'").strip()


def slugify(w):
    s = unicodedata.normalize("NFD", w.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.replace("\u0131", "i").replace("\u014b", "ng").replace("\u00f1", "n")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "shabd"


def shard_of(slug):
    s = re.sub(r"[^a-z0-9]", "", slug)
    return (s + "__")[:2] if s else "__"


def main():
    rows = list(csv.DictReader(open(os.path.join(ROOT, "words.csv"), encoding="utf-8-sig")))
    dd = json.load(open(os.path.join(ROOT, "dictdata.json"), encoding="utf-8"))
    origin = dd.get("origin", {})

    words = OrderedDict()
    for r in rows:
        w = (r.get("Shabd") or "").strip()
        if not w:
            continue
        k = key(w)
        e = words.setdefault(k, {"w": w, "pr": "", "dv": "", "s": []})
        for f, col in (("pr", "Uchcharan"), ("dv", "Devanagari")):
            v = clean(r.get(col))
            if v and not e[f]:
                e[f] = v
        sense = {
            "p": clean(r.get("Shabd-bhed")),
            "hi": clean(r.get("Hindi")),
            "en": clean(r.get("English")),
            "ex": clean(r.get("Udaharan (Santali)")),
            "tr": clean(r.get("Udaharan ka anuvad")),
            "rel": clean(r.get("Sambandhit shabd")),
        }
        e["s"].append({a: b for a, b in sense.items() if b})

    # purane URL bachaye rakhne ke liye: slugs.json (agar hai) aur w/ folder
    old = {}
    sp = os.path.join(ROOT, "wd", "slugs.json")
    if os.path.exists(sp):
        old.update(json.load(open(sp, encoding="utf-8")))
    wdir = os.path.join(ROOT, "w")
    if os.path.isdir(wdir):
        for f in os.listdir(wdir):
            if not f.endswith(".html"):
                continue
            t = open(os.path.join(wdir, f), encoding="utf-8").read()
            m = re.search(r"<h1>(.*?) <small", t)
            if m:
                old.setdefault(key(html.unescape(m.group(1))), f[:-5])

    used, slugs = set(), {}
    for k in words:  # pehle purane
        if k in old and old[k] not in used:
            slugs[k] = old[k]
            used.add(old[k])
    for k, e in words.items():
        if k in slugs:
            continue
        base = slugify(e["w"])
        s, n = base, 2
        while s in used:
            s = f"{base}-{n}"
            n += 1
        slugs[k] = s
        used.add(s)

    shards = defaultdict(dict)
    for k, e in words.items():
        if k in origin:
            e["or"] = origin[k]
        e = {a: b for a, b in e.items() if b}
        e["k"] = k
        shards[shard_of(slugs[k])][slugs[k]] = e

    out = os.path.join(ROOT, "wd")
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith(".json") and f != "slugs.json":
            os.remove(os.path.join(out, f))
    for sh, d in shards.items():
        with open(os.path.join(out, sh + ".json"), "w", encoding="utf-8") as fh:
            json.dump(d, fh, ensure_ascii=False, separators=(",", ":"))
    with open(sp, "w", encoding="utf-8") as fh:
        json.dump(slugs, fh, ensure_ascii=False, separators=(",", ":"))

    with open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8") as fh:
        fh.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
        fh.write(f"<url><loc>{SITE}/</loc><priority>1.0</priority></url>\n")
        for s in sorted(slugs.values()):
            fh.write(f"<url><loc>{SITE}/w/{s}.html</loc></url>\n")
        fh.write("</urlset>\n")

    print(f"{len(words)} shabd, {len(shards)} shards, sitemap mein {len(slugs) + 1} URL")


if __name__ == "__main__":
    main()
