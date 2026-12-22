#!/usr/bin/env python3
"""Download selected non-CSE GATE Question Paper PDFs and extract Q.1..Q.10 JSON + cropped PNGs."""

import hashlib
import json
import os
import re
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests
from PIL import Image

DATA_DIR = "/home/azam/personal/GATE/aptitude/data"
QPS_DIR = os.path.join(DATA_DIR, "raw_qps")
PAPERS_DIR = os.path.join(DATA_DIR, "papers")
IMAGES_DIR = os.path.join(DATA_DIR, "images")
os.makedirs(QPS_DIR, exist_ok=True)
os.makedirs(PAPERS_DIR, exist_ok=True)
os.makedirs(IMAGES_DIR, exist_ok=True)

DPI = 180
SCALE = DPI / 72.0


def download_pdf(url, out_path):
    if os.path.exists(out_path) and os.path.getsize(out_path) > 50000:
        return out_path
    for attempt in range(3):
        try:
            r = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=(15, 60))
            r.raise_for_status()
            with open(out_path, "wb") as f:
                f.write(r.content)
            return out_path
        except Exception as e:
            if "NameResolutionError" in str(e) or "Name or service not known" in str(e) or attempt == 2:
                raise
            time.sleep(2)
    return out_path


def parse_pages_bbox(pdf_path, max_pages=12):
    xml_str = subprocess.check_output(
        ["pdftotext", "-f", "1", "-l", str(max_pages), "-bbox-layout", pdf_path, "-"],
        text=True,
        stderr=subprocess.DEVNULL,
    )
    xml_str = re.sub(r'\sxmlns="[^"]+"', "", xml_str, count=1)
    xml_str = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", xml_str)
    root = ET.fromstring(xml_str)
    pages = []
    for p_idx, page_el in enumerate(root.findall(".//page"), start=1):
        w = float(page_el.attrib["width"])
        h = float(page_el.attrib["height"])
        words = []
        for word_el in page_el.findall(".//word"):
            words.append({
                "text": word_el.text or "",
                "xMin": float(word_el.attrib["xMin"]),
                "yMin": float(word_el.attrib["yMin"]),
                "xMax": float(word_el.attrib["xMax"]),
                "yMax": float(word_el.attrib["yMax"]),
            })
        pages.append({"page": p_idx, "width": w, "height": h, "words": words})
    return pages


def find_question_markers(pages):
    markers = []
    for p in pages:
        words = p["words"]
        for i, w in enumerate(words):
            txt = w["text"].strip()
            if w["xMin"] >= 120:
                continue
            qno = None
            m = re.match(r"^Q\.(\d+)$", txt)
            if m:
                qno = int(m.group(1))
            elif txt == "Q." and i + 1 < len(words) and re.match(r"^\d+$", words[i + 1]["text"].strip()):
                if abs(words[i + 1]["yMin"] - w["yMin"]) < 4:
                    qno = int(words[i + 1]["text"].strip())
            if qno is None:
                continue
            line_str = " ".join(x["text"] for x in words if abs(x["yMin"] - w["yMin"]) < 5)
            if re.search(r"Q\.\s*\d+\s*[–\-]\s*Q\.\s*\d+", line_str) or re.search(
                r"Carry\s+(ONE|TWO)\s+mark", line_str, re.I
            ):
                continue
            markers.append({"qno": qno, "page": p["page"], "yMin": w["yMin"]})
    seen = set()
    uniq = []
    for m in markers:
        if m["qno"] not in seen:
            seen.add(m["qno"])
            uniq.append(m)
    return sorted(uniq, key=lambda x: x["qno"])


def find_footer_y(page):
    footer_ys = [
        w["yMin"] for w in page["words"]
        if w["yMin"] > page["height"] * 0.85
        and w["text"] in ("Organizing", "Page", "GATE", "Copyright")
    ]
    return min(footer_ys) - 8 if footer_ys else page["height"] - 45


def find_header_y(page):
    header_ys = [w["yMax"] for w in page["words"] if w["yMax"] < 70]
    return max(header_ys) + 8 if header_ys else 55


def trim_bottom_whitespace(img, pad=18):
    gray = img.convert("L")
    w, h = gray.size
    px = gray.load()
    last_dark = h - 1
    found = False
    for y in range(h - 1, 0, -1):
        dark_count = sum(1 for x in range(80, w - 80, 2) if px[x, y] < 160)
        if dark_count >= 5:
            last_dark = y
            found = True
            break
    if found:
        return img.crop((0, 0, w, min(h, last_dark + pad)))
    return img


def extract_question_text(pages, cur, nxt):
    p_start, p_end = cur["page"], nxt["page"]
    lines_out = []
    for pno in range(p_start, p_end + 1):
        page = pages[pno - 1]
        y_top = (cur["yMin"] - 3) if pno == p_start else find_header_y(page)
        y_bot = (nxt["yMin"] - 3) if pno == p_end else find_footer_y(page)
        wds = [w for w in page["words"] if w["yMin"] >= y_top and w["yMax"] <= y_bot]
        # Group into lines by yMin
        wds.sort(key=lambda w: (round(w["yMin"] / 4.0), w["xMin"]))
        cur_y = None
        cur_line = []
        for w in wds:
            if cur_y is None or abs(w["yMin"] - cur_y) > 4.5:
                if cur_line:
                    lines_out.append(" ".join(cur_line))
                cur_y = w["yMin"]
                cur_line = [w["text"]]
            else:
                cur_line.append(w["text"])
        if cur_line:
            lines_out.append(" ".join(cur_line))
    txt = "\n".join(lines_out)
    txt = re.sub(r"General\s+Aptitude(?:\s*\(GA\))?", "", txt, flags=re.I)
    txt = re.sub(r"Q\.\s*\d+\s*[–\-]\s*Q\.\s*\d+\s*Carry\s+(?:ONE|TWO)\s+marks?\s*Each\.?", "", txt, flags=re.I)
    return "\n".join(ln.strip() for ln in txt.splitlines() if ln.strip())


def extract_paper(entry):
    pid = entry["id"]
    qp_pdf = os.path.join(QPS_DIR, f"{pid}.pdf")
    download_pdf(entry["qp_url"], qp_pdf)

    pages = parse_pages_bbox(qp_pdf, max_pages=14)
    markers = find_question_markers(pages)
    q11 = next((m for m in markers if m["qno"] > 10), None)
    q10 = next((m for m in markers if m["qno"] == 10), None)
    if not q10 or not q11:
        raise RuntimeError(f"{pid}: missing Q.10 or Q.11+ marker (found {[m['qno'] for m in markers]})")

    last_page = q11["page"]
    img_dir = os.path.join(IMAGES_DIR, pid)
    os.makedirs(img_dir, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmpdir:
        prefix = os.path.join(tmpdir, "page")
        subprocess.run(
            ["pdftoppm", "-png", "-r", str(DPI), "-f", "1", "-l", str(last_page), qp_pdf, prefix],
            check=True,
        )
        page_imgs = {}
        for pno in range(1, last_page + 1):
            for fmt in (f"{prefix}-{pno}.png", f"{prefix}-{pno:02d}.png", f"{prefix}-{pno:03d}.png"):
                if os.path.exists(fmt):
                    page_imgs[pno] = Image.open(fmt)
                    break

        key_map = {k["qno"]: k for k in entry["keys"]}
        questions = []
        for qno in range(1, 11):
            cur = next((m for m in markers if m["qno"] == qno), None)
            nxt = next((m for m in markers if m["qno"] > qno), None)
            if not cur or not nxt:
                raise RuntimeError(f"{pid}: missing marker for Q.{qno}")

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
                y2 = min(img1.height, int(find_footer_y(pages[p_start - 1]) * SCALE))
                if y2 - y1 > 30:
                    crops.append(img1.crop((0, y1, img1.width, y2)))
                for pno in range(p_start + 1, p_end + 1):
                    imgp = page_imgs[pno]
                    top_y = find_header_y(pages[pno - 1])
                    bot_y = (nxt["yMin"] - 6) if pno == p_end else find_footer_y(pages[pno - 1])
                    mid_words = [
                        w for w in pages[pno - 1]["words"]
                        if w["yMin"] >= top_y and w["yMax"] <= bot_y
                    ]
                    mid_text = " ".join(w["text"] for w in mid_words)
                    cleaned = re.sub(r"General\s+Aptitude(?:\s*\(GA\))?", "", mid_text, flags=re.I)
                    cleaned = re.sub(
                        r"Q\.\s*\d+\s*[–\-]\s*Q\.\s*\d+\s*Carry\s+(?:ONE|TWO)\s+marks?\s*Each\.?",
                        "",
                        cleaned,
                        flags=re.I,
                    )
                    if cleaned.strip() and bot_y - top_y > 20:
                        crops.append(imgp.crop((0, int(top_y * SCALE), imgp.width, int(bot_y * SCALE))))

            total_h = sum(c.height for c in crops)
            out = Image.new("RGB", (crops[0].width, total_h), (255, 255, 255))
            y = 0
            for c in crops:
                out.paste(c, (0, y))
                y += c.height
            out = trim_bottom_whitespace(out)
            rel_img = f"images/{pid}/q{qno}.png"
            out.save(os.path.join(DATA_DIR, rel_img), optimize=True)

            qtext = extract_question_text(pages, cur, nxt)
            k = key_map.get(qno, {})
            questions.append({
                "qno": qno,
                "marks": k.get("marks", 1 if qno <= 5 else 2),
                "type": k.get("type", "MCQ"),
                "answer": k.get("answer", ""),
                "text": qtext,
                "image": rel_img,
            })

    paper_obj = {
        "id": pid,
        "year": entry["year"],
        "session": entry["session"],
        "branch": entry["branch"],
        "branch_name": entry["branch_name"],
        "same_session_branches": entry["same_session_branches"],
        "qp_url": entry["qp_url"],
        "key_url": entry["key_url"],
        "fingerprint": hashlib.sha256(
            "".join(re.sub(r"\W+", "", q["text"].lower()) for q in questions[:3]).encode()
        ).hexdigest()[:16],
        "questions": questions,
    }
    with open(os.path.join(PAPERS_DIR, f"{pid}.json"), "w") as f:
        json.dump(paper_obj, f, indent=2)
    return paper_obj


def main():
    with open(os.path.join(DATA_DIR, "selected_2022_2026.json")) as f:
        selected = json.load(f)

    print(f"Extracting {len(selected)} selected non-CSE papers...", flush=True)
    catalog = []
    errors = []
    with ThreadPoolExecutor(max_workers=2) as ex:
        futs = {ex.submit(extract_paper, entry): entry for entry in selected}
        for fut in as_completed(futs):
            entry = futs[fut]
            try:
                p = fut.result()
                catalog.append({
                    "id": p["id"],
                    "year": p["year"],
                    "session": p["session"],
                    "branch": p["branch"],
                    "branch_name": p["branch_name"],
                    "fingerprint": p["fingerprint"],
                    "file": f"papers/{p['id']}.json",
                })
                print(f"  OK {p['id']}", flush=True)
            except Exception as e:
                errors.append((entry["id"], str(e)))
                print(f"  ERR {entry['id']}: {e}", flush=True)

    catalog.sort(key=lambda x: (-x["year"], x["session"]))
    with open(os.path.join(DATA_DIR, "catalog_2022_2026.json"), "w") as f:
        json.dump(catalog, f, indent=2)
    print(f"\nDone: {len(catalog)} papers extracted, {len(errors)} errors", flush=True)


if __name__ == "__main__":
    main()
