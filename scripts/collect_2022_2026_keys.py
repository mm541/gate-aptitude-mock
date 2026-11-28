#!/usr/bin/env python3
"""Fetch 2022-2026 official answer keys, group by session, and exclude CS sessions."""

import json
import os
import re
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests

DATA_DIR = "/home/azam/personal/GATE/aptitude/data"
KEYS_DIR = os.path.join(DATA_DIR, "raw_keys")
os.makedirs(KEYS_DIR, exist_ok=True)

PREFERRED_ORDER = [
    "DA", "ME", "EC", "EE", "CE-1", "CE-2", "CE", "IN", "AE", "CH",
    "PI", "MA", "PH", "CY", "BT", "BM", "ES", "GE", "MN", "MT",
    "NM", "PE", "AG", "AR", "EY", "ST", "TF", "XE", "XL", "GG", "GG-1", "GG-2",
]


def download_and_parse_key(item):
    year = item["year"]
    code = item["code"]
    out_pdf = os.path.join(KEYS_DIR, f"{year}_{code}.pdf")
    if not os.path.exists(out_pdf):
        for attempt in range(3):
            try:
                r = requests.get(
                    item["key_url"],
                    headers={"User-Agent": "Mozilla/5.0"},
                    timeout=(10, 20),
                )
                r.raise_for_status()
                with open(out_pdf, "wb") as f:
                    f.write(r.content)
                break
            except Exception as e:
                if attempt == 2:
                    raise
                time.sleep(1)

    txt = subprocess.check_output(["pdftotext", "-layout", out_pdf, "-"], text=True, stderr=subprocess.DEVNULL)
    sessions_data = {}
    row_re = re.compile(
        r"^\s*(\d+)\s+(\d+)\s+(MCQ|MSQ|NAT)\s+(GA)\s+([A-Za-z0-9.\-;*\s]+?)\s+(1|2)\s*$"
    )
    for line in txt.splitlines():
        m = row_re.match(line)
        if not m:
            continue
        qno = int(m.group(1))
        sess = int(m.group(2))
        qtype = m.group(3)
        ans = " ".join(m.group(5).split())
        marks = int(m.group(6))
        sessions_data.setdefault(sess, {})[qno] = {
            "qno": qno,
            "session": sess,
            "type": qtype,
            "answer": ans,
            "marks": marks,
        }
    return item, sessions_data


def main():
    with open(os.path.join(DATA_DIR, "raw_links_2021_2026.json")) as f:
        links = [x for x in json.load(f) if x["year"] >= 2022]

    # Skip redundant XH-C2..C6 (same XH session) to keep downloads lean, keep XH-C1
    links = [x for x in links if not (x["code"].startswith("XH-C") and x["code"] != "XH-C1")]
    print(f"Processing {len(links)} key PDFs...", flush=True)

    results = []
    errors = []
    done = 0
    with ThreadPoolExecutor(max_workers=3) as ex:
        futs = {ex.submit(download_and_parse_key, it): it for it in links}
        for fut in as_completed(futs):
            it = futs[fut]
            done += 1
            try:
                results.append(fut.result())
            except Exception as e:
                errors.append((it["year"], it["code"], str(e)))
            if done % 20 == 0 or done == len(links):
                print(f"  progress: {done}/{len(links)} (errors={len(errors)})", flush=True)

    if errors:
        print("Errors:", errors[:10], flush=True)

    by_year_sess = {}
    cs_sessions = set()
    for it, sdata in results:
        y = it["year"]
        code = it["code"]
        for sess, qmap in sdata.items():
            if len(qmap) != 10:
                print(f"WARN: {y} {code} sess {sess} has {len(qmap)} GA keys", flush=True)
            by_year_sess.setdefault((y, sess), []).append((it, qmap))
            if code.startswith("CS"):
                cs_sessions.add((y, sess))

    selected = []
    print("\n=== Session Summary (2022-2026) ===", flush=True)
    for (y, sess) in sorted(by_year_sess.keys(), reverse=True):
        entries = by_year_sess[(y, sess)]
        codes = sorted(it["code"] for it, _ in entries)
        is_cs = (y, sess) in cs_sessions
        tag = " [SKIP - CS SESSION]" if is_cs else ""
        print(f"  {y} Session {sess}: {', '.join(codes)}{tag}", flush=True)
        if is_cs:
            continue

        def rank(entry):
            it = entry[0]
            c = it["code"]
            # Avoid merged PDFs (e.g. 2022 me_2022.pdf / me-merged_2022.pdf) when a single-session paper exists
            is_merged = 1 if ("merged" in it["key_url"].lower() or (y == 2022 and c in ("ME", "CE"))) else 0
            r_idx = PREFERRED_ORDER.index(c) if c in PREFERRED_ORDER else 999
            return (is_merged, r_idx)

        best_it, best_qmap = min(entries, key=rank)
        selected.append({
            "id": f"{y}-{best_it['code']}-S{sess}",
            "year": y,
            "session": sess,
            "branch": best_it["code"],
            "branch_name": best_it["name"],
            "qp_url": best_it["qp_url"],
            "key_url": best_it["key_url"],
            "same_session_branches": codes,
            "keys": [best_qmap[i] for i in sorted(best_qmap.keys())],
        })

    print(f"\nTotal unique non-CS sessions (2022-2026): {len(selected)}", flush=True)
    with open(os.path.join(DATA_DIR, "selected_2022_2026.json"), "w") as f:
        json.dump(selected, f, indent=2)


if __name__ == "__main__":
    main()
