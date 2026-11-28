#!/usr/bin/env python3
"""Discover official GATE question papers & keys (2021-2026) and filter out CS sessions."""

import json
import os
import re
import subprocess
import tempfile
import time
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

BASE = "https://gate2026.iitg.ac.in/"
OUT_DIR = "/home/azam/personal/GATE/aptitude/data"
os.makedirs(OUT_DIR, exist_ok=True)

session = requests.Session()
session.headers.update({"User-Agent": "Mozilla/5.0"})


def fetch(url):
    for attempt in range(3):
        try:
            r = session.get(url, timeout=45)
            r.raise_for_status()
            return r
        except Exception as e:
            if attempt == 2:
                raise
            time.sleep(1.5)


def parse_2026():
    r = fetch(urljoin(BASE, "QPs-answer-keys.html"))
    soup = BeautifulSoup(r.text, "html.parser")
    papers = {}
    for tr in soup.find_all("tr"):
        cells = tr.find_all("td")
        if len(cells) != 4:
            continue
        for i in (0, 2):
            qp_a = cells[i].find("a", href=True)
            key_a = cells[i + 1].find("a", href=True)
            if not qp_a or not key_a:
                continue
            code = key_a.get_text(" ", strip=True).upper()
            papers[code] = {
                "year": 2026,
                "code": code,
                "name": qp_a.get_text(" ", strip=True),
                "qp_url": urljoin(BASE, qp_a["href"]),
                "key_url": urljoin(BASE, key_a["href"]),
            }
    return list(papers.values())


def parse_download_html():
    r = fetch(urljoin(BASE, "download.html"))
    soup = BeautifulSoup(r.text, "html.parser")
    items = []
    for tr in soup.find_all("tr"):
        cells = tr.find_all("td")
        if len(cells) != 4:
            continue
        for i in (0, 2):
            qp_a = cells[i].find("a", href=True)
            key_a = cells[i + 1].find("a", href=True)
            if not qp_a or not key_a:
                continue
            qp_href = qp_a["href"]
            key_href = key_a["href"]
            m = re.search(r"/(202[1-5])/", qp_href)
            if not m:
                continue
            year = int(m.group(1))
            code = key_a.get_text(" ", strip=True).upper()
            items.append({
                "year": year,
                "code": code,
                "name": qp_a.get_text(" ", strip=True),
                "qp_url": urljoin(BASE, qp_href),
                "key_url": urljoin(BASE, key_href),
            })
    return items


def extract_session_and_ga_keys(pdf_bytes):
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(pdf_bytes)
        f.flush()
        txt = subprocess.check_output(["pdftotext", f.name, "-"], text=True, stderr=subprocess.DEVNULL)
    lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
    # Find session numbers from GA rows. Formats vary slightly by year.
    # Look for "GA" section rows.
    sessions = set()
    # Try line-by-line parsing where pdftotext outputs columns on separate lines or same line
    full = "\n".join(lines)
    # 2024-2026 format: Q.No, Session, Q.Type, Section, Key/Range, Marks
    # Check 2021-2023 format too
    return txt[:800], lines[:40]


def main():
    all_items = parse_2026() + parse_download_html()
    print(f"Discovered {len(all_items)} paper entries across 2021-2026")
    by_year = {}
    for it in all_items:
        by_year.setdefault(it["year"], []).append(it)
    for y in sorted(by_year.keys(), reverse=True):
        print(f"  {y}: {len(by_year[y])} papers")

    with open(os.path.join(OUT_DIR, "raw_links_2021_2026.json"), "w") as f:
        json.dump(all_items, f, indent=2)
    print("Saved raw_links_2021_2026.json")


if __name__ == "__main__":
    main()
