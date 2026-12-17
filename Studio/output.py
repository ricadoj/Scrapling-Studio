from tasks import *
import csv, html, zipfile, os, inspect
from xml.etree import ElementTree as ET


def safe(v):
    v = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(v))
    return "'" + v if v.lstrip().startswith(("=", "+", "-", "@")) else v


def export(d):
    fmt = d["format"]
    h = unique(d["heads"])
    r = d["rows"]
    if not h:
        raise ValueError("至少保留一个字段")
    records = [dict(zip(h, v)) for v in r]
    table = [h] + r
    folder = DATA / "exports"
    folder.mkdir(exist_ok=True)
    p = folder / (time.strftime("%Y%m%d-%H%M%S-") + uid()[:5] + "." + fmt)

    def write(s):
        p.write_text(s, encoding="utf8")

    if fmt == "csv":
        with p.open("w", encoding="utf-8-sig", newline="") as f:
            csv.writer(f).writerows([[safe(x) for x in row] for row in table])
    elif fmt == "xlsx":
        import openpyxl

        wb = openpyxl.Workbook()
        ws = wb.active
        for row in table:
            ws.append([safe(x) for x in row])
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        for c in ws.columns:
            ws.column_dimensions[c[0].column_letter].width = min(
                60, max(15, max(len(str(x.value)) for x in c) * 1.5)
            )
        wb.save(p)
    elif fmt == "json":
        write(json.dumps(records, ensure_ascii=False, indent=2))
    elif fmt == "jsonl":
        write("\n".join(map(dump, records)))
    elif fmt == "txt":
        write("\n".join("\t".join(row) for row in table))
    elif fmt == "md":
        write(
            "\n".join(
                "| "
                + " | ".join(
                    str(x).replace("|", "\\|").replace("\n", "<br>") for x in row
                )
                + " |"
                for row in [h, ["---"] * len(h)] + r
            )
        )
    elif fmt == "html":
        write(
            "<meta charset=utf-8><style>table{border-collapse:collapse}td{padding:10px;border:1px solid #ddd}</style><table>"
            + "".join(
                "<tr>"
                + "".join("<td>" + html.escape(x) + "</td>" for x in row)
                + "</tr>"
                for row in table
            )
            + "</table>"
        )
    elif fmt == "xml":
        root = ET.Element("records")
        for v in records:
            node = ET.SubElement(root, "row")
            for k, x in v.items():
                ET.SubElement(node, "field", name=k).text = x
        ET.ElementTree(root).write(p, encoding="utf-8", xml_declaration=True)
    elif fmt == "sqlite":
        con = sqlite3.connect(p)
        with con:
            con.execute("CREATE TABLE records(body TEXT)")
            con.executemany(
                "INSERT INTO records VALUES(?)", [(dump(x),) for x in records]
            )
        con.close()
    elif fmt == "zip":
        with zipfile.ZipFile(p, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("records.json", dump(records))
    elif fmt == "pdf":
        from reportlab.pdfgen.canvas import Canvas
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.cidfonts import UnicodeCIDFont

        pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
        doc = Canvas(str(p))
        y = 800
        for v in records:
            for k, x in v.items():
                s = k + "   " + x
                for a in range(0, len(s), 44):
                    if y < 45:
                        doc.showPage()
                        y = 800
                    doc.setFont("STSong-Light", 11)
                    doc.drawString(35, y, s[a : a + 44])
                    y -= 17
            y -= 14
        doc.save()
    elif fmt == "py":
        import core

        g = d["group"]
        u = d["url"]
        if u.startswith(DEMO):
            raise ValueError("独立脚本请使用真实网址")
        write(
            """# 静态单页提取示例。依赖 pip install scrapling curl_cffi
import re,ipaddress,socket,time
from functools import lru_cache
from urllib.parse import urljoin,urlsplit
from urllib.robotparser import RobotFileParser
from curl_cffi import requests
from scrapling import Selector
from lxml import etree
UA="ScraplingStudio/1.1.1"
DEMO="https://studio.example/"
"""
            + "".join(
                inspect.getsource(f)
                for f in [
                    public,
                    check,
                    read,
                    robots,
                    permit,
                    fetch,
                    clean,
                    text,
                    kind,
                    query,
                    destination,
                    extract,
                ]
            )
            + f"\nurl={u!r}\nrule={g!r}\n"
            + """# 下载网页，然后在每一张卡片内按字段提取
body,final,_=fetch(url)
page=Selector(body,url=final)
for row in extract(page._root,final,rule):
    print({f["name"]:v for f,v in zip(rule["fields"],row) if f["on"]})
"""
        )
    else:
        raise ValueError("格式不支持")
    return str(p)


def assistant(d):
    import keyring

    cfg = get("ai", {})
    if d["op"] == "config":
        url = d["base"].rstrip("/")
        if check(url).scheme != "https":
            raise ValueError("要求 HTTPS API 地址")
        if d.get("key"):
            keyring.set_password("Scrapling Studio", url, d["key"])
        put("ai", dict(base=url, model=d["model"], budget=max(0, int(d["budget"]))))
        return "配置已保存"
    url = cfg.get("base", "")
    if not url:
        raise ValueError("先配置 AI 接口")
    key = keyring.get_password("Scrapling Studio", url)
    if not key:
        raise ValueError("没有为该地址保存密钥")
    name = "usage" + time.strftime("%Y%m%d")
    used = get(name, dict(tokens=0, calls=0))
    if used["calls"] >= cfg["budget"]:
        raise ValueError("达到今日调用上限")
    msg = d["message"][:1000]
    ck = "cache:" + hashlib.sha256((url + cfg["model"] + msg).encode()).hexdigest()
    if get(ck):
        return "缓存 · " + get(ck)
    used["calls"] += 1
    put(name, used)
    r = requests.post(
        url + "/chat/completions",
        headers={"Authorization": "Bearer " + key},
        json={
            "model": cfg["model"],
            "messages": [
                {
                    "role": "system",
                    "content": "你是网页数据助手，仅提供简短中文建议，不执行任何操作。",
                },
                {"role": "user", "content": msg},
            ],
            "max_tokens": 350,
        },
        timeout=30,
        allow_redirects=False,
    )
    if r.status_code != 200:
        raise ValueError("接口返回 HTTP " + str(r.status_code))
    val = r.json()
    used["tokens"] += int(val.get("usage", {}).get("total_tokens", 0))
    put(name, used)
    a = val["choices"][0]["message"]["content"]
    put(ck, a)
    return a
