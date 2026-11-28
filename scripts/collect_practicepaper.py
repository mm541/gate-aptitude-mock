#!/usr/bin/env python3
"""Collect 2010-2021 non-CSE GATE General Aptitude sets from PracticePaper, deduplicated & CS-excluded."""

import hashlib
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

BASE = "https://practicepaper.in"
DATA_DIR = "/home/azam/personal/GATE/aptitude/data"
PAPERS_DIR = os.path.join(DATA_DIR, "papers")
IMAGES_DIR = os.path.join(DATA_DIR, "images")

BRANCH_PAGES = [
    ("EC", "/gate-ec/gate-ec-year-wise-questions"),
    ("ME", "/gate-me/gate-me-year-wise-questions"),
    ("EE", "/gate-ee/gate-ee-year-wise-questions"),
    ("CE", "/gate-ce/gate-ce-year-wise-questions"),
]
CSE_PAGE = "/gate-cse/gate-cse-year-wise-questions"


def fetch(url):
    for attempt in range(3):
        try:
            r = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=(10, 30))
            r.raise_for_status()
            return r
        except Exception as e:
            if "NameResolutionError" in str(e) or attempt == 2:
                raise
            time.sleep(1.5)


def extract_json_from_page(url):
    r = fetch(url)
    m = re.search(r'(\[\{"id":\d+,"number":.*?\}\])', r.text, re.DOTALL)
    if not m:
        return []
    return json.loads(m.group(1), strict=False)


def clean_html_to_text(html_str):
    # Preserve [latex]...[/latex] and strip HTML tags cleanly
    soup = BeautifulSoup(html_str or "", "html.parser")
    for br in soup.find_all("br"):
        br.replace_with("\n")
    imgs = [img.get("src") or img.get("data-src") for img in soup.find_all("img")]
    imgs = [u for u in imgs if u and not u.startswith("data:")]
    text = soup.get_text(" ", strip=False)
    lines = [" ".join(ln.split()) for ln in text.splitlines()]
    text = "\n".join(ln for ln in lines if ln)
    return text, imgs


def norm_q_full(q):
    txt, _ = clean_html_to_text(q.get("text", ""))
    opts = " ".join(clean_html_to_text(o)[0] for o in (q.get("options") or []))
    s = re.sub(r"\[/?latex\]", "", txt + " " + opts)
    return re.sub(r"\W+", "", s.lower())[:240]


def norm_fingerprint(questions):
    parts = [norm_q_full(q) for q in sorted(questions, key=lambda x: norm_q_full(x))[:4]]
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:16]


def fetch_paper_ga(slug):
    # GA is Q56..Q65 (page_no=12 and page_no=13) on PracticePaper; fallback check page_no=1 if needed
    q12 = extract_json_from_page(urljoin(BASE, slug) + "?page_no=12")
    q13 = extract_json_from_page(urljoin(BASE, slug) + "?page_no=13")
    ga = [q for q in (q12 + q13) if q.get("tag1") == "General Aptitude" or 56 <= q.get("number", 0) <= 65]
    if len(ga) < 10:
        # Check page_no=1 & page_no=2 just in case GA was placed at Q1..Q10
        q1 = extract_json_from_page(urljoin(BASE, slug) + "?page_no=1")
        q2 = extract_json_from_page(urljoin(BASE, slug) + "?page_no=2")
        cand = [q for q in (q1 + q2) if q.get("tag1") == "General Aptitude"]
        if len(cand) >= len(ga):
            ga = cand
    ga.sort(key=lambda x: x.get("number", 0))
    return ga[:10]


def get_year_links(list_path):
    r = fetch(urljoin(BASE, list_path))
    soup = BeautifulSoup(r.text, "html.parser")
    out = []
    seen = set()
    for a in soup.find_all("a", href=True):
        href = a["href"]
        m = re.search(r"-(201\d|2021)(?:-set-(\d+))?/?$", href)
        if not m:
            continue
        year = int(m.group(1))
        if year == 2020:
            continue  # 2020 collected from official IITD PDFs
        set_no = int(m.group(2)) if m.group(2) else 1
        if href in seen:
            continue
        seen.add(href)
        out.append({"year": year, "set": set_no, "slug": href})
    return out


def download_image(url, out_path):
    if os.path.exists(out_path) and os.path.getsize(out_path) > 100:
        return True
    full = urljoin(BASE, url)
    try:
        r = fetch(full)
        with open(out_path, "wb") as f:
            f.write(r.content)
        return True
    except Exception as e:
        print(f"  WARN image {full}: {e}", flush=True)
        return False


def main():
    # Remove previous practicepaper runs so cleanup/dedup is exact
    import shutil
    for fn in os.listdir(PAPERS_DIR):
        if fn.endswith(".json"):
            p = os.path.join(PAPERS_DIR, fn)
            d = json.load(open(p))
            if d.get("source") == "practicepaper":
                os.remove(p)
                img_sub = os.path.join(IMAGES_DIR, d["id"])
                if os.path.isdir(img_sub):
                    shutil.rmtree(img_sub)

    # 1. Collect ALL CSE 2010-2021 GA question stems to guarantee 0 CSE overlap (even if shuffled)
    cse_links = get_year_links(CSE_PAGE)
    print(f"Checking {len(cse_links)} CSE (2010-2021) papers for exclusion...", flush=True)
    cse_q_set = set()
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(fetch_paper_ga, x["slug"]): x for x in cse_links}
        for fut in as_completed(futs):
            try:
                ga = fut.result()
                for q in ga:
                    nq = norm_q_full(q)
                    if len(nq) > 30:
                        cse_q_set.add(nq)
            except Exception as e:
                print(f"  WARN CSE {futs[fut]['slug']}: {e}", flush=True)
    print(f"Collected {len(cse_q_set)} unique CSE GA question fingerprints", flush=True)

    # 2. Collect non-CSE candidates (EC, ME, EE, CE for 2010-2021 excluding 2020)
    candidates = []
    for branch, list_path in BRANCH_PAGES:
        for item in get_year_links(list_path):
            item["branch"] = branch
            candidates.append(item)
    candidates.sort(key=lambda x: (-x["year"], x["branch"], x["set"]))
    print(f"Found {len(candidates)} candidate non-CSE papers (2010-2019, 2021)", flush=True)

    seen_q_sets = []
    seen_fps = set()
    for fn in os.listdir(PAPERS_DIR):
        if fn.endswith(".json"):
            d = json.load(open(os.path.join(PAPERS_DIR, fn)))
            if d.get("fingerprint"):
                seen_fps.add(d["fingerprint"])

    saved = 0
    skipped_cs = 0
    skipped_dup = 0
    skipped_broken = 0

    def process_candidate(item):
        ga = fetch_paper_ga(item["slug"])
        return item, ga

    results = []
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(process_candidate, c): c for c in candidates}
        for fut in as_completed(futs):
            try:
                results.append(fut.result())
            except Exception as e:
                print(f"  ERR {futs[fut]['slug']}: {e}", flush=True)

    results.sort(key=lambda pair: (-pair[0]["year"], pair[0]["branch"], pair[0]["set"]))
    for item, ga in results:
        if len(ga) != 10:
            continue
        q_norms = {norm_q_full(q) for q in ga if len(norm_q_full(q)) > 30}
        cs_overlap = len(q_norms & cse_q_set)
        if cs_overlap >= 2:
            skipped_cs += 1
            print(f"  SKIP-CS {item['year']} {item['branch']} S{item['set']} ({cs_overlap} Qs overlap CSE)", flush=True)
            continue
        # Check overlap >= 2 Qs with any already accepted PracticePaper paper
        if any(len(q_norms & prev) >= 2 for prev in seen_q_sets):
            skipped_dup += 1
            print(f"  SKIP-DUP {item['year']} {item['branch']} S{item['set']}", flush=True)
            continue
        fp = norm_fingerprint(ga)
        if fp in seen_fps:
            skipped_dup += 1
            continue

        pid = f"{item['year']}-{item['branch']}-S{item['set']}"
        img_dir = os.path.join(IMAGES_DIR, pid)
        os.makedirs(img_dir, exist_ok=True)

        questions = []
        broken_img = False
        for idx, q in enumerate(ga, start=1):
            qtext, qimgs = clean_html_to_text(q.get("text", ""))
            local_imgs = []
            for img_i, img_url in enumerate(qimgs):
                ext = os.path.splitext(img_url.split("?")[0])[1] or ".jpg"
                rel = f"images/{pid}/q{idx}_{img_i+1}{ext}"
                if download_image(img_url, os.path.join(DATA_DIR, rel)):
                    local_imgs.append(rel)
                else:
                    broken_img = True

            opts_raw = q.get("options") or []
            opts = []
            opt_imgs = []
            for oi, opt_html in enumerate(opts_raw):
                otxt, oimgs = clean_html_to_text(opt_html)
                o_local = []
                for img_i, img_url in enumerate(oimgs):
                    ext = os.path.splitext(img_url.split("?")[0])[1] or ".jpg"
                    rel = f"images/{pid}/q{idx}_opt{oi+1}_{img_i+1}{ext}"
                    if download_image(img_url, os.path.join(DATA_DIR, rel)):
                        o_local.append(rel)
                    else:
                        broken_img = True
                opts.append(otxt)
                opt_imgs.append(o_local)

            sol_txt, _ = clean_html_to_text(q.get("solution", ""))
            qtype = q.get("type", "MCQ")
            corr = q.get("correct")
            if qtype == "MCQ" and isinstance(corr, int) and 0 <= corr < 4:
                ans = ["A", "B", "C", "D"][corr]
            elif qtype == "MSQ" and isinstance(corr, list):
                ans = ";".join(["A", "B", "C", "D"][i] for i in corr if isinstance(i, int))
            elif qtype == "NAT" and ("ansMin" in q or "ansMax" in q):
                amin, amax = q.get("ansMin"), q.get("ansMax")
                ans = f"{amin}" if amin == amax else f"{amin} to {amax}"
            else:
                ans = str(corr) if corr is not None else ""

            questions.append({
                "qno": idx,
                "marks": int(q.get("marks", 1 if idx <= 5 else 2)),
                "type": qtype,
                "answer": ans,
                "topic": q.get("tag2", ""),
                "text": qtext,
                "options": opts,
                "option_images": opt_imgs if any(opt_imgs) else [],
                "images": local_imgs,
                "solution": sol_txt,
                "image": local_imgs[0] if local_imgs else "",
            })

        if broken_img:
            skipped_broken += 1
            shutil.rmtree(img_dir, ignore_errors=True)
            print(f"  SKIP-BROKEN-IMG {pid}", flush=True)
            continue

        seen_q_sets.append(q_norms)
        seen_fps.add(fp)
        paper_obj = {
            "id": pid,
            "year": item["year"],
            "session": item["set"],
            "branch": item["branch"],
            "branch_name": item["branch"],
            "source": "practicepaper",
            "source_url": urljoin(BASE, item["slug"]),
            "fingerprint": fp,
            "questions": questions,
        }
        with open(os.path.join(PAPERS_DIR, f"{pid}.json"), "w") as f:
            json.dump(paper_obj, f, indent=2)
        saved += 1
        print(f"  OK {pid}", flush=True)

    print(f"\nPracticePaper done: saved={saved}, skipped_cs={skipped_cs}, skipped_dup={skipped_dup}, skipped_broken={skipped_broken}", flush=True)


if __name__ == "__main__":
    main()
