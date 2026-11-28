#!/usr/bin/env python3
"""Verify all extracted papers, check question-level uniqueness & CSE exclusion, and build catalog.json."""

import glob
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

BASE = "https://practicepaper.in"
DATA_DIR = "/home/azam/personal/GATE/aptitude/data"
PAPERS_DIR = os.path.join(DATA_DIR, "papers")


def norm_q(q_or_text):
    if isinstance(q_or_text, dict):
        text = (q_or_text.get("text", "") or "") + " " + " ".join(q_or_text.get("options") or [])
    else:
        text = q_or_text or ""
    t = re.sub(r"\[/?latex\]", "", text)
    t = re.sub(r"\W+", "", t.lower())
    return t[:240]


def fetch_cse_questions_pp():
    r = requests.get(urljoin(BASE, "/gate-cse/gate-cse-year-wise-questions"), headers={"User-Agent": "Mozilla/5.0"}, timeout=20)
    soup = BeautifulSoup(r.text, "html.parser")
    slugs = sorted({a["href"] for a in soup.find_all("a", href=True) if re.search(r"-(201\d|2021)(?:-set-\d+)?/?$", a["href"])})

    def get_ga(slug):
        qs = []
        for p in (12, 13):
            rp = requests.get(urljoin(BASE, slug) + f"?page_no={p}", headers={"User-Agent": "Mozilla/5.0"}, timeout=20)
            m = re.search(r'(\[\{"id":\d+,"number":.*?\}\])', rp.text, re.DOTALL)
            if m:
                arr = json.loads(m.group(1), strict=False)
                qs.extend(q for q in arr if q.get("tag1") == "General Aptitude" or 56 <= q.get("number", 0) <= 65)
        return slug, qs

    cse_q_norms = {}
    with ThreadPoolExecutor(max_workers=4) as ex:
        for fut in as_completed([ex.submit(get_ga, s) for s in slugs]):
            slug, qs = fut.result()
            print(f"  CSE check {slug}: {len(qs)} GA qs")
            for q in qs:
                txt = BeautifulSoup(q.get("text", ""), "html.parser").get_text(" ", strip=True)
                opts = " ".join(BeautifulSoup(o, "html.parser").get_text(" ", strip=True) for o in (q.get("options") or []))
                n = norm_q(txt + " " + opts)
                if len(n) > 30:
                    cse_q_norms[n] = slug
    return cse_q_norms


def main():
    print("Fetching PracticePaper CSE 2010-2021 GA questions for question-level overlap check...")
    cse_q_norms = fetch_cse_questions_pp()
    print(f"Total unique normalized CSE GA question stems (2010-2021): {len(cse_q_norms)}")

    files = sorted(glob.glob(os.path.join(PAPERS_DIR, "*.json")))
    print(f"\nChecking {len(files)} paper JSON files...")

    seen_q_to_paper = {}
    issues = []
    catalog = []
    by_year = {}

    for fn in files:
        d = json.load(open(fn))
        pid = d["id"]
        qs = d.get("questions", [])
        if len(qs) != 10:
            issues.append(f"{pid}: expected 10 questions, got {len(qs)}")
        cs_hits = []
        dup_hits = []
        for q in qs:
            if not str(q.get("answer", "")).strip():
                issues.append(f"{pid} Q{q['qno']}: missing answer")
            for img_field in ([q.get("image")] if q.get("image") else []) + q.get("images", []):
                img_path = os.path.join(DATA_DIR, img_field)
                if not os.path.exists(img_path) or os.path.getsize(img_path) < 100:
                    issues.append(f"{pid} Q{q['qno']}: missing/empty image {img_field}")
            for olist in q.get("option_images", []):
                for img_field in olist:
                    img_path = os.path.join(DATA_DIR, img_field)
                    if not os.path.exists(img_path) or os.path.getsize(img_path) < 100:
                        issues.append(f"{pid} Q{q['qno']}: missing option image {img_field}")

            nq = norm_q(q)
            if len(nq) > 30:
                if nq in cse_q_norms:
                    cs_hits.append((q["qno"], cse_q_norms[nq]))
                if nq in seen_q_to_paper and seen_q_to_paper[nq][0] != pid:
                    dup_hits.append((q["qno"], seen_q_to_paper[nq]))
                else:
                    seen_q_to_paper[nq] = (pid, q["qno"])

        if cs_hits:
            issues.append(f"{pid}: OVERLAPS WITH CSE: {cs_hits}")
        if dup_hits:
            issues.append(f"{pid}: DUPLICATE QUESTION(S): {dup_hits}")

        by_year[d["year"]] = by_year.get(d["year"], 0) + 1
        catalog.append({
            "id": pid,
            "year": d["year"],
            "session": d.get("session"),
            "branch": d["branch"],
            "branch_name": d.get("branch_name", d["branch"]),
            "source": d.get("source", "official_pdf"),
            "file": f"papers/{pid}.json",
            "question_count": len(qs),
        })

    catalog.sort(key=lambda x: (-x["year"], str(x["session"]), x["branch"]))
    with open(os.path.join(DATA_DIR, "catalog.json"), "w") as f:
        json.dump(catalog, f, indent=2)

    print("\n=== Papers by Year ===")
    for y in sorted(by_year.keys(), reverse=True):
        print(f"  {y}: {by_year[y]} papers ({by_year[y]*10} questions)")
    print(f"Total papers: {len(catalog)} ({len(catalog)*10} questions)")
    print(f"Issues found ({len(issues)}):")
    for iss in issues:
        print(" ", iss)


if __name__ == "__main__":
    main()
