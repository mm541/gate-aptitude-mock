#!/usr/bin/env python3
"""Fetch GATE 2020 PDFs from gate2026.iitg.ac.in, group by session, exclude CS, and extract GA Q1..Q10."""

import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup
from PIL import Image

BASE = "https://gate2026.iitg.ac.in/"
DATA_DIR = "/home/azam/personal/GATE/aptitude/data"
QPS_DIR = os.path.join(DATA_DIR, "raw_qps")
PAPERS_DIR = os.path.join(DATA_DIR, "papers")
IMAGES_DIR = os.path.join(DATA_DIR, "images")
os.makedirs(QPS_DIR, exist_ok=True)

DPI = 180
SCALE = DPI / 72.0
PREFERRED = ["CE", "IN", "PI", "CH", "EC", "EE", "ME", "AE", "MA", "PH", "CY", "BT", "BM"]


def fetch(url):
    for attempt in range(3):
        try:
            r = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=(15, 60))
            r.raise_for_status()
            return r
        except Exception:
            if attempt == 2:
                raise
            time.sleep(1.5)


def get_2020_links():
    r = fetch(urljoin(BASE, "download.html"))
    soup = BeautifulSoup(r.text, "html.parser")
    seen = {}
    for tr in soup.find_all("tr"):
        cells = tr.find_all("td")
        if len(cells) != 4:
            continue
        for i in (0, 2):
            qp_a = cells[i].find("a", href=True)
            key_a = cells[i + 1].find("a", href=True)
            if not qp_a or not key_a:
                continue
            href = qp_a["href"]
            if "/2020/" not in href:
                continue
            code = key_a.get_text(" ", strip=True).upper()
            seen[code] = {
                "year": 2020,
                "code": code,
                "name": qp_a.get_text(" ", strip=True),
                "url": urljoin(BASE, href),
            }
    return list(seen.values())


def parse_all_sections_in_pdf(item):
    code = item["code"]
    pdf_path = os.path.join(QPS_DIR, f"2020_{code}_raw.pdf")
    if not os.path.exists(pdf_path) or os.path.getsize(pdf_path) < 50000:
        r = fetch(item["url"])
        with open(pdf_path, "wb") as f:
            f.write(r.content)

    info = subprocess.check_output(["pdfinfo", pdf_path], text=True)
    total_pages = int([ln for ln in info.splitlines() if ln.startswith("Pages:")][0].split(":")[1].strip())

    # Scan per page to locate each "GA - General Aptitude" start page and each "Answer Key" block
    ga_start_pages = []
    key_blocks = []  # ordered list of (sess, qmap)
    row_re = re.compile(
        r"^\s*(\d+)\s+(\d+)\s+(MCQ|MSQ|NAT)\s+(GA)\s+([A-Za-z0-9.\-;*\s]+?)\s+(1|2)\s*$"
    )
    cur_sess_map = {}
    for pno in range(1, total_pages + 1):
        txt = subprocess.check_output(
            ["pdftotext", "-f", str(pno), "-l", str(pno), "-layout", pdf_path, "-"],
            text=True,
            stderr=subprocess.DEVNULL,
        )
        if "GA - General Aptitude" in txt:
            ga_start_pages.append(pno)
        for line in txt.splitlines():
            m = row_re.match(line)
            if m:
                qno = int(m.group(1))
                sess = int(m.group(2))
                cur_sess_map.setdefault(sess, {})[qno] = {
                    "qno": qno,
                    "session": sess,
                    "type": m.group(3),
                    "answer": " ".join(m.group(5).split()),
                    "marks": int(m.group(6)),
                }

    # Map ordered GA blocks to ordered sessions appearing in the PDF
    # Note: ga_start_pages order matches answer key order in merged PDFs (e.g. CE1 then CE2)
    ordered_sessions = list(cur_sess_map.keys())
    sections = []
    for idx, sess in enumerate(ordered_sessions):
        qmap = cur_sess_map[sess]
        if len(qmap) != 10:
            continue
        start_page = ga_start_pages[idx] if idx < len(ga_start_pages) else 1
        subcode = f"{code}{idx+1}" if len(ordered_sessions) > 1 else code
        sections.append({
            "item": item,
            "subcode": subcode,
            "pdf_path": pdf_path,
            "start_page": start_page,
            "end_scan_page": min(total_pages, start_page + 5),
            "session": sess,
            "qmap": qmap,
        })
    return sections


def parse_pages_bbox_range(pdf_path, p_from, p_to):
    xml_str = subprocess.check_output(
        ["pdftotext", "-f", str(p_from), "-l", str(p_to), "-bbox-layout", pdf_path, "-"],
        text=True,
        stderr=subprocess.DEVNULL,
    )
    xml_str = re.sub(r'\sxmlns="[^"]+"', "", xml_str, count=1)
    root = ET.fromstring(xml_str)
    pages = {}
    for idx, page_el in enumerate(root.findall(".//page")):
        pno = p_from + idx
        w = float(page_el.attrib["width"])
        h = float(page_el.attrib["height"])
        words = [{
            "text": word_el.text or "",
            "xMin": float(word_el.attrib["xMin"]),
            "yMin": float(word_el.attrib["yMin"]),
            "xMax": float(word_el.attrib["xMax"]),
            "yMax": float(word_el.attrib["yMax"]),
        } for word_el in page_el.findall(".//word")]
        pages[pno] = {"page": pno, "width": w, "height": h, "words": words}
    return pages


def find_markers_2020(pages):
    markers = []
    for pno in sorted(pages.keys()):
        p = pages[pno]
        words = p["words"]
        for i, w in enumerate(words):
            if w["xMin"] >= 100:
                continue
            txt = w["text"].strip()
            qno = None
            if txt == "Q.No." and i + 1 < len(words) and re.match(r"^\d+$", words[i + 1]["text"].strip()):
                if abs(words[i + 1]["yMin"] - w["yMin"]) < 4:
                    qno = int(words[i + 1]["text"].strip())
            elif re.match(r"^Q\.No\.(\d+)$", txt):
                qno = int(re.match(r"^Q\.No\.(\d+)$", txt).group(1))
            if qno is not None:
                markers.append({"qno": qno, "page": pno, "yMin": w["yMin"]})

    ga_markers = []
    end_marker = None
    seen = set()
    found_10 = False
    for m in markers:
        if not found_10:
            if 1 <= m["qno"] <= 10 and m["qno"] not in seen:
                seen.add(m["qno"])
                ga_markers.append(m)
                if m["qno"] == 10:
                    found_10 = True
        else:
            end_marker = dict(m)
            break

    if end_marker is not None:
        p_end = pages[end_marker["page"]]
        # Look for Core section header (e.g. "EC: Electronics...", "CE1: Civil...", "CH: Chemical...") above end_marker
        for w in sorted(p_end["words"], key=lambda x: x["yMin"]):
            if w["xMin"] < 120 and 80 < w["yMin"] < end_marker["yMin"]:
                if re.match(r"^[A-Z]{2}\d?:$", w["text"].strip()) or re.match(r"^Q1\s*-\s*Q\d+$", w["text"].strip()):
                    if end_marker["yMin"] - w["yMin"] < 120:
                        end_marker = {"qno": 11, "page": end_marker["page"], "yMin": w["yMin"] - 4}
                        break
        end_marker["qno"] = 11
        ga_markers.append(end_marker)
    return ga_markers


def trim_bottom_whitespace(img, pad=16):
    gray = img.convert("L")
    w, h = gray.size
    px = gray.load()
    for y in range(h - 1, 0, -1):
        if sum(1 for x in range(40, w - 40, 2) if px[x, y] < 160) >= 5:
            return img.crop((0, 0, w, min(h, y + pad)))
    return img


def extract_2020_section(sec, same_session_branches):
    item = sec["item"]
    sess = sec["session"]
    pid = f"2020-{sec['subcode']}-S{sess}"
    pages = parse_pages_bbox_range(sec["pdf_path"], sec["start_page"], sec["end_scan_page"])
    markers = find_markers_2020(pages)
    q11 = next((m for m in markers if m["qno"] > 10), None)
    q10 = next((m for m in markers if m["qno"] == 10), None)
    if not q10 or not q11:
        raise RuntimeError(f"{pid}: missing Q10/Q11 (found {[m['qno'] for m in markers]})")

    last_page = q11["page"]
    img_dir = os.path.join(IMAGES_DIR, pid)
    os.makedirs(img_dir, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmpdir:
        prefix = os.path.join(tmpdir, "page")
        subprocess.run(
            ["pdftoppm", "-png", "-r", str(DPI), "-f", str(sec["start_page"]), "-l", str(last_page), sec["pdf_path"], prefix],
            check=True,
        )
        page_imgs = {}
        for pno in range(sec["start_page"], last_page + 1):
            for fmt in (f"{prefix}-{pno}.png", f"{prefix}-{pno:02d}.png", f"{prefix}-{pno:03d}.png"):
                if os.path.exists(fmt):
                    page_imgs[pno] = Image.open(fmt)
                    break

        questions = []
        for qno in range(1, 11):
            cur = next(m for m in markers if m["qno"] == qno)
            nxt = next(m for m in markers if m["qno"] > qno)
            p_start, p_end = cur["page"], nxt["page"]
            crops = []
            if p_start == p_end:
                img = page_imgs[p_start]
                y1 = max(0, int((cur["yMin"] - 6) * SCALE))
                y2 = min(img.height, int((nxt["yMin"] - 6) * SCALE))
                crops.append(img.crop((0, y1, img.width, y2)))
            else:
                img1 = page_imgs[p_start]
                y1 = max(0, int((cur["yMin"] - 6) * SCALE))
                y2 = min(img1.height, int(785 * SCALE))
                crops.append(img1.crop((0, y1, img1.width, y2)))
                for pno in range(p_start + 1, p_end + 1):
                    imgp = page_imgs[pno]
                    # Continuation pages in 2020 start content near y=22 (only page 1 has big banner)
                    top_y = 20
                    bot_y = (nxt["yMin"] - 6) if pno == p_end else 785
                    if bot_y - top_y > 20:
                        # Skip if continuation page only contains section banner like "Q6 - Q10 carry two marks each."
                        mid_words = [
                            w["text"] for w in pages[pno]["words"]
                            if w["yMin"] >= top_y and w["yMax"] <= bot_y
                        ]
                        cleaned = re.sub(r"Q\d+\s*-\s*Q\d+\s*carry\s+(?:one|two)\s+marks?\s*each\.?", "", " ".join(mid_words), flags=re.I)
                        # Note: question text in 2020 is raster/vector without words, so check dark pixels in image crop!
                        crop_img = imgp.crop((0, int(top_y * SCALE), imgp.width, int(bot_y * SCALE)))
                        if cleaned.strip() or crop_img.height > 40:
                            # If only Q6-Q10 banner text exists and crop is small, skip
                            if not cleaned.strip() and mid_words and crop_img.height < 80:
                                continue
                            crops.append(crop_img)

            total_h = sum(c.height for c in crops)
            out = Image.new("RGB", (crops[0].width, total_h), (255, 255, 255))
            y = 0
            for c in crops:
                out.paste(c, (0, y))
                y += c.height
            out = trim_bottom_whitespace(out)
            rel_img = f"images/{pid}/q{qno}.png"
            out.save(os.path.join(DATA_DIR, rel_img), optimize=True)

            k = sec["qmap"][qno]
            questions.append({
                "qno": qno,
                "marks": k["marks"],
                "type": k["type"],
                "answer": k["answer"],
                "text": "",
                "image": rel_img,
            })

    paper_obj = {
        "id": pid,
        "year": 2020,
        "session": sess,
        "branch": sec["subcode"],
        "branch_name": item["name"],
        "same_session_branches": same_session_branches,
        "qp_url": item["url"],
        "key_url": item["url"],
        "fingerprint": hashlib.sha256(
            "".join(q["answer"] for q in questions).encode()
        ).hexdigest()[:16],
        "questions": questions,
    }
    with open(os.path.join(PAPERS_DIR, f"{pid}.json"), "w") as f:
        json.dump(paper_obj, f, indent=2)
    return paper_obj


def main():
    # Clean up previous 2020 files before re-extracting
    for fn in os.listdir(PAPERS_DIR):
        if fn.startswith("2020-"):
            os.remove(os.path.join(PAPERS_DIR, fn))
    for d in os.listdir(IMAGES_DIR):
        if d.startswith("2020-"):
            shutil.rmtree(os.path.join(IMAGES_DIR, d))

    items = get_2020_links()
    all_sections = []
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(parse_all_sections_in_pdf, it): it for it in items}
        for fut in as_completed(futs):
            try:
                all_sections.extend(fut.result())
            except Exception as e:
                print(f"ERR {futs[fut]['code']}: {e}", flush=True)

    by_sess = {}
    cs_sessions = set()
    for sec in all_sections:
        sess = sec["session"]
        by_sess.setdefault(sess, []).append(sec)
        if sec["item"]["code"].startswith("CS"):
            cs_sessions.add(sess)

    print("=== GATE 2020 Sessions (including split CE1/CE2, ME1/ME2) ===", flush=True)
    extracted = []
    for sess in sorted(by_sess.keys()):
        entries = by_sess[sess]
        codes = sorted(e["subcode"] for e in entries)
        skip = sess in cs_sessions
        print(f"  2020 Session {sess}: {', '.join(codes)}" + (" [SKIP - CS]" if skip else ""), flush=True)
        if skip:
            continue
        def rank(s):
            c = s["item"]["code"]
            return PREFERRED.index(c) if c in PREFERRED else 999
        best = min(entries, key=rank)
        p = extract_2020_section(best, codes)
        extracted.append(p["id"])
        print(f"  Extracted {p['id']}", flush=True)

    print(f"Total 2020 non-CS papers extracted: {len(extracted)}", flush=True)


if __name__ == "__main__":
    main()
