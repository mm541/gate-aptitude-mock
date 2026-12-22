#!/usr/bin/env python3
"""Download and add GATE CS/CSE General Aptitude papers (2010-2026) without touching existing papers."""

import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urljoin

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)

import collect_2020 as c2020
import collect_practicepaper as cpp
import extract_papers as ep

DATA_DIR = "/home/azam/personal/GATE/aptitude/data"
KEYS_DIR = os.path.join(DATA_DIR, "raw_keys")
PAPERS_DIR = os.path.join(DATA_DIR, "papers")
IMAGES_DIR = os.path.join(DATA_DIR, "images")
RAW_LINKS = os.path.join(DATA_DIR, "raw_links_2021_2026.json")

BRANCH_NAME_CS = "Computer Science & Information Technology"


def parse_cs_key_pdf(pdf_path):
    txt = subprocess.check_output(["pdftotext", "-layout", pdf_path, "-"], text=True, stderr=subprocess.DEVNULL)
    sessions = {}
    row_re = re.compile(
        r"^\s*(\d+)\s+(\d+)\s+(MCQ|MSQ|NAT)\s+(GA)\s+([A-Za-z0-9.\-;*\s]+?)\s+(1|2)\s*$"
    )
    for line in txt.splitlines():
        m = row_re.match(line)
        if not m:
            continue
        qno, sess, qtype, _, ans, marks = m.groups()
        sessions.setdefault(int(sess), {})[int(qno)] = {
            "qno": int(qno),
            "session": int(sess),
            "type": qtype,
            "answer": " ".join(ans.split()),
            "marks": int(marks),
        }
    return sessions


def add_official_2022_2026():
    links = json.load(open(RAW_LINKS))
    cs_links = [x for x in links if x["year"] >= 2022 and x["code"].upper().startswith("CS")]
    entries = []
    for it in cs_links:
        key_pdf = os.path.join(KEYS_DIR, f"{it['year']}_{it['code']}.pdf")
        if not os.path.exists(key_pdf):
            print(f"  WARN missing key PDF: {key_pdf}", flush=True)
            continue
        sessions = parse_cs_key_pdf(key_pdf)
        for sess, qmap in sessions.items():
            if len(qmap) != 10:
                print(f"  WARN {it['year']} {it['code']} S{sess}: {len(qmap)} keys", flush=True)
                continue
            entries.append({
                "id": f"{it['year']}-{it['code']}-S{sess}",
                "year": it["year"],
                "session": sess,
                "branch": it["code"],
                "branch_name": BRANCH_NAME_CS,
                "qp_url": it["qp_url"],
                "key_url": it["key_url"],
                "same_session_branches": [it["code"]],
                "keys": [qmap[i] for i in sorted(qmap.keys())],
            })

    print(f"\n[1/3] Extracting {len(entries)} official CS PDFs (2022-2026)...", flush=True)
    ok = []
    errs = []
    for e in sorted(entries, key=lambda x: (-x["year"], x["session"])):
        out_json = os.path.join(PAPERS_DIR, f"{e['id']}.json")
        if os.path.exists(out_json):
            print(f"  SKIP-EXISTS {e['id']}", flush=True)
            ok.append(e["id"])
            continue
        try:
            ep.extract_paper(e)
            ok.append(e["id"])
            print(f"  OK {e['id']}", flush=True)
        except Exception as exc:
            errs.append((e["id"], str(exc)))
            print(f"  ERR {e['id']}: {exc}", flush=True)
    return ok, errs


def add_official_2020():
    print("\n[2/3] Extracting official 2020 CS PDF from local raw_qps/2020_CS_raw.pdf...", flush=True)
    pdf_path = os.path.join(DATA_DIR, "raw_qps", "2020_CS_raw.pdf")
    if not os.path.exists(pdf_path):
        print("  ERR missing 2020_CS_raw.pdf", flush=True)
        return [], [("2020-CS", "missing PDF")]
    item = {
        "year": 2020,
        "code": "CS",
        "name": BRANCH_NAME_CS,
        "url": "https://gate2026.iitg.ac.in/doc/download/2020/CS_2020.pdf",
    }
    sections = c2020.parse_all_sections_in_pdf(item)
    ok = []
    errs = []
    for sec in sections:
        pid = f"2020-{sec['subcode']}-S{sec['session']}"
        if os.path.exists(os.path.join(PAPERS_DIR, f"{pid}.json")):
            print(f"  SKIP-EXISTS {pid}", flush=True)
            ok.append(pid)
            continue
        try:
            c2020.extract_2020_section(sec, ["CS"])
            ok.append(pid)
            print(f"  OK {pid}", flush=True)
        except Exception as exc:
            errs.append((pid, str(exc)))
            print(f"  ERR {pid}: {exc}", flush=True)
    return ok, errs


def add_practicepaper_cs():
    print("\n[3/3] Collecting CS papers (2010-2019, 2021) from PracticePaper...", flush=True)
    cs_links = cpp.get_year_links(cpp.CSE_PAGE)
    cs_links.sort(key=lambda x: (-x["year"], x["set"]))
    print(f"  Found {len(cs_links)} CS slugs on PracticePaper", flush=True)

    # Check existing fingerprints & normalized questions so we never duplicate an existing paper
    existing_fps = set()
    existing_q_sets = []
    for fn in glob.glob(os.path.join(PAPERS_DIR, "*.json")):
        d = json.load(open(fn))
        if d.get("fingerprint"):
            existing_fps.add(d["fingerprint"])
        norms = set()
        for q in d.get("questions", []):
            txt = (q.get("text") or "") + " " + " ".join(q.get("options") or [])
            s = re.sub(r"\[/?latex\]", "", txt)
            n = re.sub(r"\W+", "", s.lower())[:240]
            if len(n) > 30:
                norms.add(n)
        if norms:
            existing_q_sets.append((d["id"], norms))

    results = []
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(cpp.fetch_paper_ga, it["slug"]): it for it in cs_links}
        for fut in as_completed(futs):
            it = futs[fut]
            try:
                results.append((it, fut.result()))
            except Exception as exc:
                print(f"  ERR fetch {it['slug']}: {exc}", flush=True)

    results.sort(key=lambda pair: (-pair[0]["year"], pair[0]["set"]))
    ok = []
    errs = []
    for item, ga in results:
        pid = f"{item['year']}-CS-S{item['set']}"
        if os.path.exists(os.path.join(PAPERS_DIR, f"{pid}.json")):
            print(f"  SKIP-EXISTS {pid}", flush=True)
            ok.append(pid)
            continue
        if len(ga) != 10:
            errs.append((pid, f"expected 10 GA qs, got {len(ga)}"))
            print(f"  SKIP-COUNT {pid}: {len(ga)} qs", flush=True)
            continue

        q_norms = {cpp.norm_q_full(q) for q in ga if len(cpp.norm_q_full(q)) > 30}
        dup_match = next((eid for eid, en in existing_q_sets if len(q_norms & en) >= 2), None)
        if dup_match:
            print(f"  SKIP-DUP {pid} (overlaps {dup_match})", flush=True)
            continue
        fp = cpp.norm_fingerprint(ga)
        if fp in existing_fps:
            print(f"  SKIP-FP {pid}", flush=True)
            continue

        img_dir = os.path.join(IMAGES_DIR, pid)
        os.makedirs(img_dir, exist_ok=True)
        questions = []
        broken_img = False
        for idx, q in enumerate(ga, start=1):
            qtext, qimgs = cpp.clean_html_to_text(q.get("text", ""))
            local_imgs = []
            for img_i, img_url in enumerate(qimgs):
                ext = os.path.splitext(img_url.split("?")[0])[1] or ".jpg"
                rel = f"images/{pid}/q{idx}_{img_i+1}{ext}"
                if cpp.download_image(img_url, os.path.join(DATA_DIR, rel)):
                    local_imgs.append(rel)
                else:
                    broken_img = True

            opts_raw = q.get("options") or []
            opts = []
            opt_imgs = []
            for oi, opt_html in enumerate(opts_raw):
                otxt, oimgs = cpp.clean_html_to_text(opt_html)
                o_local = []
                for img_i, img_url in enumerate(oimgs):
                    ext = os.path.splitext(img_url.split("?")[0])[1] or ".jpg"
                    rel = f"images/{pid}/q{idx}_opt{oi+1}_{img_i+1}{ext}"
                    if cpp.download_image(img_url, os.path.join(DATA_DIR, rel)):
                        o_local.append(rel)
                    else:
                        broken_img = True
                opts.append(otxt)
                opt_imgs.append(o_local)

            sol_txt, _ = cpp.clean_html_to_text(q.get("solution", ""))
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
            shutil.rmtree(img_dir, ignore_errors=True)
            errs.append((pid, "broken image"))
            print(f"  SKIP-BROKEN-IMG {pid}", flush=True)
            continue

        # Clean empty image folder if no images were needed
        if not os.listdir(img_dir):
            shutil.rmtree(img_dir, ignore_errors=True)

        existing_fps.add(fp)
        existing_q_sets.append((pid, q_norms))
        paper_obj = {
            "id": pid,
            "year": item["year"],
            "session": item["set"],
            "branch": "CS",
            "branch_name": BRANCH_NAME_CS,
            "source": "practicepaper",
            "source_url": urljoin(cpp.BASE, item["slug"]),
            "fingerprint": fp,
            "questions": questions,
        }
        with open(os.path.join(PAPERS_DIR, f"{pid}.json"), "w") as f:
            json.dump(paper_obj, f, indent=2)
        ok.append(pid)
        print(f"  OK {pid}", flush=True)
    return ok, errs


def verify_and_rebuild_catalog():
    print("\n=== Verifying all papers & rebuilding data/catalog.json ===", flush=True)
    files = sorted(glob.glob(os.path.join(PAPERS_DIR, "*.json")))
    issues = []
    catalog = []
    by_year = {}
    seen_q = {}

    for fn in files:
        d = json.load(open(fn))
        pid = d["id"]
        qs = d.get("questions", [])
        if len(qs) != 10:
            issues.append(f"{pid}: expected 10 questions, got {len(qs)}")
        for q in qs:
            if not str(q.get("answer", "")).strip():
                issues.append(f"{pid} Q{q['qno']}: missing answer")
            for img_field in ([q.get("image")] if q.get("image") else []) + q.get("images", []):
                ip = os.path.join(DATA_DIR, img_field)
                if not os.path.exists(ip) or os.path.getsize(ip) < 100:
                    issues.append(f"{pid} Q{q['qno']}: missing/empty image {img_field}")
            for olist in q.get("option_images", []):
                for img_field in olist:
                    ip = os.path.join(DATA_DIR, img_field)
                    if not os.path.exists(ip) or os.path.getsize(ip) < 100:
                        issues.append(f"{pid} Q{q['qno']}: missing option image {img_field}")
            txt = (q.get("text") or "") + " " + " ".join(q.get("options") or [])
            nq = re.sub(r"\W+", "", re.sub(r"\[/?latex\]", "", txt).lower())[:240]
            if len(nq) > 30:
                if nq in seen_q and seen_q[nq][0] != pid:
                    issues.append(f"DUP: {pid} Q{q['qno']} == {seen_q[nq][0]} Q{seen_q[nq][1]}")
                else:
                    seen_q[nq] = (pid, q["qno"])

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

    print("By year:", dict(sorted(by_year.items(), reverse=True)))
    print(f"Total papers: {len(catalog)} ({len(catalog)*10} questions)")
    print(f"Issues ({len(issues)}):")
    for iss in issues:
        print(" ", iss)
    return len(catalog), issues


if __name__ == "__main__":
    ok1, e1 = add_official_2022_2026()
    ok2, e2 = add_official_2020()
    ok3, e3 = add_practicepaper_cs()
    print(f"\nSummary: 2022-26={len(ok1)} (err={len(e1)}), 2020={len(ok2)} (err={len(e2)}), 2010-21={len(ok3)} (err={len(e3)})")
    for tag, el in (("2022-26", e1), ("2020", e2), ("2010-21", e3)):
        for pid, msg in el:
            print(f"  [{tag} ERR] {pid}: {msg}")
    verify_and_rebuild_catalog()
