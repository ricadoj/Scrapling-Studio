"""Snapshot hit testing in document coordinates. No scroll mutations during selection."""

from core import BASE, kind
from urllib.parse import urlsplit, unquote
import secrets

SCRIPT = (BASE / "frame.js").read_text(encoding="utf-8-sig")


class Frame:
    def __init__(self, engine):
        self.id = secrets.token_hex(10)
        self.handle = engine.page.evaluate_handle(SCRIPT)
        self.nodes = self.handle.evaluate("f=>f.list")
        self.engine = engine

    def hints(self):
        res = []
        for item in self.nodes:
            u = item["link"] or item["src"]
            if not u:
                continue
            if (
                kind("", u) in ["文件", "音频", "视频"]
                or (item["link"] and item["tag"] != "a")
                or any(k in item["txt"] for k in ["下载", "仓库", "网盘", "资源包"])
            ):
                if u not in [x["url"] for x in res]:
                    host = urlsplit(u).hostname or ""
                    fallback = host
                    if kind("", u) in ["文件", "音频", "视频"]:
                        fallback = unquote(urlsplit(u).path.split("/")[-1]) or fallback
                    res.append({"label": item["txt"][:65] or fallback, "url": u})
        return res[:60]

    def inside(self, x, y):
        for i, n in enumerate(self.nodes):
            a, b, w, h = n["box"]
            if a <= x <= a + w and b <= y <= b + h:
                yield i

    def hit(self, d):
        ids = list(self.inside(d["x"], d["y"]))
        if not ids:
            raise ValueError("未命中可见内容，请点文字或图片。")

        def rank(i):
            n = self.nodes[i]
            w, h = n["box"][2:]
            return (
                int(bool(n["link"])) * 3 + int(n["control"]) * 2 + int(bool(n["src"])),
                n["z"],
                -w * h,
                i,
            )

        i = max(ids, key=rank)
        if d.get("activate"):
            n = self.nodes[i]
            if n["link"] or not n["control"]:
                raise ValueError("只能展开预览中的普通按钮")
            el = self.handle.evaluate_handle("(f,i)=>f.items[i]", i).as_element()
            el.click(timeout=4000)
            self.engine.page.wait_for_timeout(750)
            return
        for _ in range(min(int(d.get("up", 0)), 15)):
            p = self.nodes[i]["parent"]
            if p < 0:
                break
            i = p
        n = self.nodes[i].copy()
        n["exact"] = self.handle.evaluate("(f,i)=>f.exact(f.items[i])", i)
        n["attr"] = (
            "href"
            if n["link"] and n["tag"] == "a"
            else "target-url"
            if n["link"]
            else "src"
            if n["tag"] in ("audio", "img", "video")
            else "bg-src"
            if n["src"]
            else ""
        )
        n["box"] = [m["box"] for m in self.nodes if m["sel"] == n["sel"]][:500]
        k = i
        while k >= 0 and not self.nodes[k]["card"]:
            k = self.nodes[k]["parent"]
        if k >= 0:
            n["container"] = self.nodes[k]["sel"]
        return n

    def region(self, d):
        x, y, w, h = d["rect"]
        rows = []
        seen = set()
        for n in self.nodes:
            a, b, c, e = n["box"]
            if min(a + c, x + w) <= max(x, a) or min(b + e, y + h) <= max(y, b):
                continue
            overlap = (min(a + c, x + w) - max(x, a)) * (min(b + e, y + h) - max(y, b))
            if overlap < 0.28 * min(w * h, c * e):
                continue
            link = n["link"] or n["src"]
            if not link and not (n["txt"] and n["leaf"]):
                continue
            category = kind("", link) if link else "文本"
            row = (category, n["txt"], link)
            if row not in seen:
                rows.append(row)
                seen.add(row)
        return rows
