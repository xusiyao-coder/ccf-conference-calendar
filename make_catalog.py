"""Build the offline catalog from the v7 HTML transcription and official PDF text."""
import argparse
import collections
import html
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

FIELDS = [
    ("DS", "体系结构与并行计算", "cpu", "计算机体系结构/并行与分布计算/存储系统", (5, 6, 8, 10)),
    ("NW", "计算机网络", "network", "计算机网络", (13, 14, 15, 17)),
    ("SC", "网络与信息安全", "shield", "网络与信息安全", (20, 21, 22, 24)),
    ("SE", "软件工程与系统软件", "code", "软件工程/系统软件/程序设计语言", (27, 28, 30, 32)),
    ("DB", "数据库与数据挖掘", "database", "数据库/数据挖掘/内容检索", (35, 36, 37, 38)),
    ("CT", "计算机科学理论", "theory", "计算机科学理论", (41, 42, 43, 44)),
    ("CG", "计算机图形学与多媒体", "layers", "计算机图形学与多媒体", (47, 48, 49, 51)),
    ("AI", "人工智能", "spark", "人工智能", (57, 58, 59, 61)),
    ("HI", "人机交互与普适计算", "pointer", "人机交互与普适计算", (64, 65, 66, 67)),
    ("MX", "交叉、综合与新兴", "globe", "交叉/综合/新兴", (70, 71, 72, 73)),
]

def identifier(url):
    path = urlsplit(url).path.lower().strip("/")
    path = re.sub(r"/index\.html?$", "", path)
    return path.removeprefix("db/")

def compact(name):
    return "".join(char for char in name.casefold() if char.isalnum())

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("html", type=Path)
    parser.add_argument("pdf_text", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    pages = re.split(r"(?m)^\^PAGE (\d+)\n", args.pdf_text.read_text())
    pages = {int(number): content for number, content in zip(pages[1::2], pages[2::2])}
    fields = {full: key for key, _, _, full, _ in FIELDS}
    groups = collections.defaultdict(list)
    for row in re.findall(r'<tr class="item"[^>]*>(.*?)</tr>', args.html.read_text(), re.S):
        number = re.search(r'<th[^>]*>(\d+)</th>', row)
        columns = re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)
        if len(columns) != 5 or columns[3] != "会议":
            continue
        name, full, rank, _, field = columns
        name = html.unescape(name).strip()
        url = html.unescape(re.search(r'href="([^"]*)"', full)[1])
        full = " ".join(html.unescape(re.sub(r'<[^>]+>', "", full)).split())
        alternate = []
        if name == "FSCD":
            alternate = ["conf/fscd"]
            url = "https://dblp.org/db/conf/rta/"
        if name == "ICSS":
            alternate = ["conf/icss"]
            url = "https://dblp.org/db/conf/service/"
        if name == "ECML-PKDD":
            alternate = ["conf/pkdd"]
        dblp = identifier(url) if "/db/" in url else ""
        groups[fields[field], rank].append({
            "id": fields[field] + ":" + str(number[1]) + ":" + rank,
            "name": name, "full": full, "field": fields[field], "rank": rank,
            "number": int(number[1]), "dblp": dblp,
            "link": url, "alternate": alternate,
        })

    venues = []
    for key, _, _, _, boundaries in FIELDS:
        for i, rank in enumerate("ABC"):
            items = groups[key, rank]
            pdf = "\n".join(pages[page] for page in range(boundaries[i], boundaries[i + 1]))
            # Check the URL identity sequence against the official PDF. Some PDF URLs
            # have a line break inside the hostname or path.
            official_paths = re.findall(r'https?://[^\s/]*?(?:\s*trier\.de)?/\s*db/\s*(conf|journals)/\s*([\w.+-]+)', pdf)
            official = [f"{a}/{b}".lower() for a, b in official_paths]
            ours = []
            for item in items:
                if item["dblp"]:
                    ours.append(item["dblp"])
                if item["name"] == "ECML-PKDD":
                    ours.extend(item["alternate"])
            if official != ours:
                raise ValueError(f"{key} {rank}: PDF {official}; HTML {ours}")
            for item in items:
                if compact(item["name"]) not in compact(pdf):
                    raise ValueError(f"Conference missing from PDF tier: {item['name']}")
                venues.append(item)

    aliases = {
        "ACM SIGOPS ATC": ["USENIX ATC", "ATC"],
        "CASAXR": ["CASA"],
        "NeurIPS": ["NIPS"],
        "WWW": ["The Web Conference"],
        "FSE": ["ESEC/FSE"],
        "S&P": ["IEEE S&P", "Oakland", "IEEE SP"],
        "SIGKDD": ["KDD"],
    }
    for item in venues:
        if not item["name"]:
            assert item["dblp"] == "conf/haptics"
            item["name"] = "WHC"
        item["aliases"] = aliases.get(item["name"], [])
    assert collections.Counter(v["rank"] for v in venues) == {"A": 58, "B": 132, "C": 196}
    assert len({v["id"] for v in venues}) == len(venues)
    payload = {"fields": [{
        "id": key, "short": short, "icon": icon, "name": full,
    } for key, short, icon, full, _ in FIELDS], "venues": venues}
    args.output.write_text("window.catalog = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n")

if __name__ == "__main__":
    main()
