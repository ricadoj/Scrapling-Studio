import re, json, io, ipaddress, socket, time, threading, hashlib
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urldefrag, unquote
from urllib.robotparser import RobotFileParser
from scrapling import Selector
from curl_cffi import requests
from functools import lru_cache
from collections import Counter
from lxml import etree

BASE = Path(__file__).resolve().parent
DATA = BASE.parent / "Data"
DATA.mkdir(exist_ok=True)
DEMO = "https://studio.example/"
UA = "ScraplingStudio/1.1.1"


@lru_cache(maxsize=500)
def public(host):
    return all(
        ipaddress.ip_address(a[4][0]).is_global for a in socket.getaddrinfo(host, None)
    )


def check(u):
    a = urlsplit(u)
    if (
        a.scheme not in ("http", "https")
        or not a.hostname
        or a.username
        or "\\" in u
        or any(ord(c) < 32 for c in u)
        or not public(a.hostname)
    ):
        raise ValueError("仅支持公网 HTTP/HTTPS 地址")
    return a


def read(u, limit, timeout=22):
    check(u)
    with requests.Session() as session:
        with session.stream(
            "GET", u, headers={"User-Agent": UA}, timeout=timeout, allow_redirects=False
        ) as r:
            if r.status_code in (301, 302, 303, 307, 308):
                return None, urljoin(u, r.headers["location"])
            if r.status_code >= 400:
                raise ValueError("HTTP " + str(r.status_code))
            data = bytearray()
            for b in r.iter_content():
                data.extend(b)
                if len(data) > limit:
                    raise ValueError("内容超出大小上限")
            return bytes(data), r.headers.get("content-type", "")


@lru_cache(maxsize=100)
def robots(origin, period):
    rp = RobotFileParser()
    u = origin + "/robots.txt"
    for i in range(4):
        try:
            b, target = read(u, 1024 * 1024, 10)
        except ValueError as e:
            if str(e) in ["HTTP 404", "HTTP 410"]:
                return None
            raise
        if b is not None:
            rp.parse(b.decode("utf8", "replace").splitlines())
            return rp
        u = target
    raise ValueError("robots.txt 重定向过多")


def permit(u):
    if u.startswith(DEMO):
        return
    a = check(u)
    rp = robots(a.scheme + "://" + a.netloc, int(time.time() / 1800))
    if rp and not rp.can_fetch(UA, u):
        raise ValueError("该路径的 robots.txt 规则不允许采集")


def fetch(u, limit=8000000, timeout=22):
    for _ in range(6):
        permit(u)
        b, t = read(u, limit, timeout)
        if b is not None:
            return b, u, t
        u = t
    raise ValueError("重定向过多")


def clean(s):
    return " ".join(str(s or "").split())


def text(x):
    return clean(" ".join(x.itertext()))


def kind(n, v):
    v = str(v)
    if re.search("编号|学号|型号|邮编|编码|^id$", n, re.I) or re.match(r"^0\d+$", v):
        return "标识符"
    for pat, k in [
        (r"\.(jpg|png|svg|webp|jpeg|gif|avif)([?#].*)?$", "图片"),
        (r"\.(mp4|webm|mov)([?#].*)?$", "视频"),
        (r"\.(mp3|wav|ogg|flac|m4a|aac|opus)([?#].*)?$", "音频"),
        (r"\.(zip|pdf|xlsx?|docx?|pptx?|csv|txt|rar|7z)([?#].*)?$", "文件"),
        ("^https?://", "链接"),
        (r"^\d{4}[-/年]\d{1,2}", "日期"),
        (r"^[-+]?\d+(\.\d+)?$", "数值"),
        (r"^[$¥￥€]", "金额"),
        (r"^[-+]?\d+(\.\d+)?\s*[a-zA-Z℃％%元]+$", "数值＋单位"),
        ("^(true|false|是|否)$", "布尔值"),
    ]:
        if re.search(pat, v, re.I):
            return k
    return "文本" if v else "未知"


def unique(names):
    out = []
    for i, n in enumerate(names):
        n = clean(n)[:64] or "字段" + str(i + 1)
        t = n
        j = 1
        while t in out:
            j += 1
            t = n + str(j)
        out.append(t)
    return out


def field(name, sel="", attr="", **kw):
    return dict(name=name, sel=sel, attr=attr, on=True, **kw)


def part(x):
    return x.tag + "".join(
        "." + c
        for c in x.get("class", "").split()[:1]
        if re.fullmatch(r"[a-zA-Z_][\w-]*", c)
    )


def groups(html, u):
    root = Selector(html, url=u)._root
    out = []

    def add(name, sel, fs, **kw):
        if fs:
            out.append(dict(title=name, sel=sel, fields=fs, **kw))

    for i, t in enumerate(root.xpath("//table")[:20]):
        tr = t.xpath("./tr|./thead/tr|./tbody/tr|./tfoot/tr")
        if not tr:
            continue
        h = bool(tr[0].xpath("./th"))
        ns = unique([text(c) for c in tr[0]] if h else [""] * len(tr[0]))
        add(
            "表格 " + str(i + 1),
            "xpath:(//table)["
            + str(i + 1)
            + "]/*[self::thead or self::tbody or self::tfoot]/tr | (//table)["
            + str(i + 1)
            + "]/tr",
            [
                field(n, "xpath:./*[self::th or self::td][" + str(j + 1) + "]")
                for j, n in enumerate(ns)
            ],
            skip=int(h),
        )
    seen = set()
    for par in root.xpath("//*[count(*) >= 2]")[:1800]:
        if len(seen) >= 16:
            break
        kids = [
            x
            for x in par
            if isinstance(x.tag, str)
            and x.tag
            in ("div", "article", "section", "li", "dl", "figure", "blockquote")
        ]
        counts = Counter(map(part, kids))
        for x in kids:
            key = part(x)
            if counts[key] < 2:
                continue
            sel = part(par) + " > " + key
            if sel in seen:
                continue
            fs = []
            paths = set()
            for leaf in x.xpath(
                ".//*[not(*) and normalize-space()]|.//img|.//a[@href]"
            )[:40]:
                if leaf.tag in ("script", "style", "svg", "path", "br"):
                    continue
                s = part(leaf)
                if len(x.cssselect(s)) > 1:
                    s = part(leaf.getparent()) + " > " + s
                label = (
                    leaf.get("itemprop")
                    or ("标题" if leaf.tag == "a" and leaf.get("aria-label") else None)
                    or leaf.get("aria-label")
                    or leaf.get("class", "").split(" ")[0]
                    or leaf.tag
                )
                for attr in (
                    ["src"]
                    if leaf.tag == "img"
                    else ["", "href"]
                    if leaf.tag == "a"
                    else [""]
                ):
                    if (s, attr) in paths:
                        continue
                    paths.add((s, attr))
                    fs.append(field(label + (" · " + attr if attr else ""), s, attr))
            if not fs and text(x):
                fs = [field("正文")]
            if not fs:
                continue
            seen.add(sel)
            for f, n in zip(fs, unique([f["name"] for f in fs])):
                f["name"] = n
            add("重复区 · " + key, sel, fs)
            break
    for n, sel, fs in [
        (
            "图片",
            "img",
            [
                field("图片", "", "src"),
                field("说明", "", "alt"),
                field("候选图", "", "srcset"),
            ],
        ),
        (
            "正文",
            "h1,h2,h3,h4,p,blockquote,pre",
            [field("文本"), field("标签", "", "tag")],
        ),
        (
            "跳转按钮",
            "[data-href],button[onclick], [role=button][onclick]",
            [field("名称"), field("地址", "", "target-url")],
        ),
        ("链接", "a[href]", [field("文字"), field("地址", "", "href")]),
        (
            "视频",
            "video,video source",
            [field("视频", "", "src"), field("封面", "", "poster")],
        ),
        ("音频", "audio,audio source", [field("音频", "", "src")]),
        ("附件", "a[href]", [field("文件名"), field("地址", "", "href")]),
        ("代码", "pre,code", [field("代码", "", "raw")]),
        (
            "元数据",
            "meta[content]",
            [
                field("名称", "", "name"),
                field("属性", "", "property"),
                field("值", "", "content"),
            ],
        ),
        (
            "结构化数据",
            'script[type="application/ld+json"],script[type="application/json"]',
            [field("JSON", "", "raw")],
        ),
        ("SVG", "svg", [field("图形", "", "html")]),
        ("全文", "body", [field("正文")]),
    ]:
        if root.cssselect(sel):
            add(n, sel, fs, files=n == "附件")
    return out


def query(node, s):
    if not s:
        return [node]
    return node.xpath(s[6:]) if s.startswith("xpath:") else node.cssselect(s)


def destination(y):
    raw = y.get("href") or y.get("data-href")
    if not raw:
        m = re.search(
            r"""(?:location(?:\.href)?\s*=|(?:open|location\.assign)\s*\()\s*['"]([^'"]+)['"]""",
            y.get("onclick", ""),
        )
        if m:
            raw = m.group(1)
    return raw or ""


def extract(root, u, g):
    rows = []
    for x in query(root, g["sel"])[g.get("skip", 0) :][:5000]:
        row = []
        for f in g["fields"]:
            ns = query(x, f["sel"]) if hasattr(x, "tag") else [x]
            v = ""
            if ns:
                y = ns[0]
                a = f["attr"]
                if not hasattr(y, "tag"):
                    v = str(y)
                elif not a:
                    v = (
                        text(y)
                        or y.get("aria-label")
                        or y.get("alt")
                        or y.get("title")
                        or ""
                    )
                elif a == "target-url":
                    raw = destination(y)
                    v = urljoin(u, raw) if raw else ""
                    if not v.lower().startswith(("http://", "https://")):
                        v = ""
                elif a == "bg-src":
                    m = re.search(r"""url\(['"]?([^)'"]+)""", y.get("style", ""))
                    v = urljoin(u, m.group(1)) if m else ""
                elif a == "raw":
                    v = "".join(y.itertext())
                elif a == "html":
                    v = etree.tostring(
                        y, encoding="unicode", method="html", with_tail=False
                    )
                elif a == "tag":
                    v = y.tag
                else:
                    v = (
                        (y.get("data-src") or y.get("data-original") or y.get("src"))
                        if a == "src"
                        else y.get(a)
                    )
                    if v and a in ["href", "src", "poster"]:
                        v = urljoin(u, v)
            row.append(str(v or "")[:50000])
        if g.get("title") == "跳转按钮" and not row[-1]:
            continue
        if g.get("title") == "跳转按钮" and not row[0]:
            row[0] = urlsplit(row[-1]).hostname or "链接"
        if g.get("files") and kind("", row[-1]) != "文件":
            continue
        if any(row):
            rows.append(row)
    return rows


def analyze(html, u):
    root = Selector(html, url=u)._root
    gs = []
    for g in groups(html, u):
        try:
            rows = extract(root, u, g)
        except Exception:
            continue
        if not rows:
            continue
        g["count"] = len(rows)
        for i, f in enumerate(g["fields"]):
            f["sample"] = next((r[i][:120] for r in rows if r[i]), "")
            f["type"] = kind(f["name"], f["sample"])
        gs.append(g)
    return gs


def demo(u):
    if "members" in u:
        body = (
            "<h1>创客社 · 虚构名册</h1><table><tr><th>姓名</th><th>学号</th><th>兴趣</th><th>入社日期</th></tr>"
            + "".join(
                f"<tr><td>{n}</td><td>00{1023 + i}</td><td>{a}</td><td>2025-09-0{i + 1}</td></tr>"
                for i, (n, a) in enumerate(
                    zip(
                        ["林晓", "许星", "陈雨", "周明"],
                        ["机器人", "摄影", "绘画", "机器人"],
                    )
                )
            )
            + "</table>"
        )
    elif "lab" in u:
        body = (
            "<h1>实验记录 · 06</h1><table>"
            + "".join(
                "<tr>" + "".join("<td>" + v + "</td>" for v in r.split()) + "</tr>"
                for r in [
                    "Alpha-X 3.72V 1200mAh 85℃",
                    "Alpha-Y 3.85V 2500mAh 90℃",
                    "Alpha-Z 4.20V 3000mAh 95℃",
                ]
            )
            + "</table>"
        )
    else:
        more = "page2" in u
        body = (
            "<small>FIELD NOTES　 /　 VOL. 06</small><h1>山野影集 · "
            + ("暮色" if more else "初夏")
            + "</h1><section>"
        )
        for i, (n, c) in enumerate(
            zip(
                (
                    ["远山", "潮声", "长风"]
                    if more
                    else [
                        "雾落山谷",
                        "橘色海岸",
                        "蓝色时刻",
                        "松林深处",
                        "沙丘日记",
                        "月下雪峰",
                    ]
                ),
                ["#589c96", "#d67d55", "#5872b5", "#428374", "#c78b50", "#8278a3"],
            )
        ):
            body += f'<article><img alt="{n}" src="{DEMO}art/{i}.svg"><h3 class="作品">{n}</h3><span class="摄影师">{["林溪", "余舟", "江南"][i % 3]}</span><b class="收藏">{[126, 98, 216, 75, 60, 158][i]}</b></article>'
        body += (
            '</section><p>用镜头记录山海之间的光线变化。</p><a href="members">社团名册</a>　<a href="lab">实验记录</a>　<a href="notes.txt">拍摄手记</a>'
            + ("" if more else '　<a rel="next" href="page2">下一页 →</a>')
        )
    return (
        '<!doctype html><meta charset=utf-8><style>body{font:20px Microsoft Yahei;color:#183745;padding:32px;background:#fffdf9}section{display:grid;grid-template-columns:repeat(3,1fr);gap:28px}img{width:100%;border-radius:14px}h3{margin:10px 0}b{float:right;color:teal}b:before{content:"♡ "}small{letter-spacing:5px;color:teal}a{color:teal}table{width:100%;text-align:left;border-collapse:collapse}th,td{padding:20px;border-bottom:1px solid #ddd}th{background:#e4f3ec}</style>'
        + body
    )


def asset(u):
    if "/art/" in u:
        i = int(u.split("/")[-1][0])
        c = ["#408886", "#c67547", "#556eb3", "#387366", "#bb854a", "#75649e"][i]
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 180"><rect width="360" height="180" fill="{c}"/><path fill="#fff" opacity=".48" d="M0 0H360V180H0Z"/><circle cx="{245 if i % 2 == 0 else 99}" cy="55" r="27" fill="#fff0c8"/><path fill="{c}" d="M0 110L68 55 110 90 164 {24 + i * 12} 274 110 360 64V180H0Z"/><path opacity=".3" d="M0 85Q170 187 360 89V180H0Z"/><path fill="#102740" opacity=".45" d="M0 170Q175 80 360 160V180H0Z"/></svg>'
        ).encode(), "image/svg+xml"
    if u.endswith(".txt"):
        return "山野影集 · 本地练习资料".encode(), "text/plain"
    return demo(u).encode(), "text/html; charset=utf-8"
