from output import *
from interaction import Frame
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from concurrent.futures import ThreadPoolExecutor
import secrets, sys, subprocess, webbrowser, atexit

pool = ThreadPoolExecutor(1)
engine = None
current = None
token = secrets.token_urlsafe(32)
frame = None


def preview(d):
    global engine, current, frame
    if engine is None:
        engine = Browser()
    op = d["op"]
    if op != "open" and (
        frame is None or (d.get("frameId") and d["frameId"] != frame.id)
    ):
        raise ValueError("预览已改变，请刷新此页再操作。")
    if op in ("open", "activate", "recapture", "more"):
        old = engine.page
        if op == "open":
            engine.page = engine.context.new_page()
            engine.page.on("popup", lambda p: p.close())
        try:
            if op == "open":
                engine.visit(d["url"], d)
            elif op == "activate":
                frame.hit(d)
            elif op == "more":
                engine.page.evaluate(
                    "scrollTo(0,document.documentElement.scrollHeight)"
                )
                engine.page.wait_for_timeout(1100)
            p = engine.page
            p.evaluate(
                'document.documentElement.style.scrollBehavior="auto";window.scrollTo(0,0)'
            )
            p.wait_for_timeout(180)
            img = engine.capture()
            f = Frame(engine)
            h, u = p.content(), p.url
            if len(h) > 12000000:
                raise ValueError("网页超过 12 MB，请选择更小的页面")
            gs = analyze(h, u)
            gs.sort(key=lambda x: x["title"].startswith("重复区") and x["count"] < 2)
            if not gs:
                raise ValueError("未找到可提取的内容")
            resp = dict(
                url=u, groups=gs, img=img, title=p.title(), frame=f.id, hints=f.hints()
            )
            current = (Selector(h, url=u)._root, u, h)
        except Exception:
            if op == "open":
                engine.page.close()
                engine.page = old
            raise
        if op == "open":
            old.close()
        elif frame:
            try:
                frame.handle.dispose()
            except Exception:
                pass
        frame = f
        return resp
    root, u, h = current
    if op == "source":
        return h[:500000]
    if op == "pick":
        return frame.hit(d)
    if op == "region":
        return frame.region(d)
    if op == "test":
        return extract(root, u, d["group"])
    if op == "rule":
        q = d["sel"]
        nodes = query(root, q)
        return [text(x)[:300] if hasattr(x, "tag") else str(x) for x in nodes[:20]]


def api(d):
    op = d["op"]
    if op in [
        "open",
        "source",
        "pick",
        "test",
        "rule",
        "region",
        "activate",
        "more",
        "recapture",
    ]:
        return pool.submit(preview, d).result()
    if op == "save":
        put("projects", d["projects"])
        return True
    if op == "state":
        return dict(
            projects=get("projects", {}),
            ai=get("ai", {}),
            usage=get("usage" + time.strftime("%Y%m%d"), {}),
            path=str(DATA),
            draft=get("draft"),
        )
    if op == "draft":
        put("draft", d["draft"])
        return True
    if op in ["config", "ask"]:
        return assistant(d)
    if op == "export":
        return export(d)
    if op == "editor":
        path = Path(d["path"]).resolve()
        if (
            path.parent != (DATA / "exports").resolve()
            or path.suffix != ".py"
            or not path.is_file()
        ):
            raise ValueError("请先导出脚本")
        editor = (
            Path(os.environ.get("LOCALAPPDATA", ""))
            / "Programs/Microsoft VS Code/Code.exe"
        )
        subprocess.Popen(
            [str(editor) if editor.is_file() else "notepad.exe", str(path)]
        )
        return True
    if op == "doc":
        import base64

        content = io.BytesIO(base64.b64decode(d["body"]))
        if d["ext"] == "pdf":
            from pypdf import PdfReader

            return [
                [str(i + 1), (x.extract_text() or "")[:50000]]
                for i, x in enumerate(PdfReader(content).pages[:150])
            ]
        if d["ext"] == "docx":
            from docx import Document

            return [
                [str(i + 1), x.text]
                for i, x in enumerate(Document(content).paragraphs[:5000])
                if x.text
            ]
        if d["ext"] == "xlsx":
            from openpyxl import load_workbook

            return [
                [str(x) if x is not None else "" for x in r]
                for r in load_workbook(
                    content, read_only=True, data_only=True
                ).active.iter_rows(max_row=5001, max_col=50, values_only=True)
                if any(x is not None for x in r)
            ]
        raise ValueError("不支持的文档类型")
    if op == "folder":
        os.startfile(DATA)
        return True
    if op == "jobs":
        return dict(list=listjobs(), timers=timers())
    if op == "control":
        control(d["id"], d["action"])
        return True
    if op == "result":
        i = d["id"]
        s, b = job(i)
        rr = rows(i)
        if b.get("prev") and d.get("diff"):
            prev = rows(b["prev"])
            a = {tuple(r) for r in prev}
            z = {tuple(r) for r in rr}
            rr = (
                [r for r in rr if tuple(r) not in a]
                if d["diff"] == "add"
                else [r for r in prev if tuple(r) not in z]
            )
        return dict(rows=rr, config=b["c"])
    if op == "run":
        c = d["config"]
        for k, lo, hi in [
            ("interval", 1, 120),
            ("retry", 0, 4),
            ("limit", 1, 2000),
            ("maxrows", 1, 100000),
            ("minutes", 1, 1440),
            ("depth", 0, 50),
            ("mb", 1, 200),
            ("every", 0, 99999),
        ]:
            c[k] = max(lo, min(hi, int(c[k])))
        return new(c)
    raise ValueError("功能不存在")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def respond(self, b, t, status=200):
        self.send_response(status)
        self.send_header("Content-Type", t + "; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
        )
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        if self.headers.get("Host") != host or self.path not in [
            "/",
            "/app.js",
            "/style.css",
        ]:
            return self.send_error(404)
        f, t = {
            "/": ("index.html", "text/html"),
            "/app.js": ("app.js", "text/javascript"),
            "/style.css": ("style.css", "text/css"),
        }[self.path]
        self.respond((BASE / f).read_bytes().replace(b"__TOKEN__", token.encode()), t)

    def do_POST(self):
        global seen
        if (
            self.headers.get("Host") != host
            or self.headers.get("Origin") != "http://" + host
            or self.headers.get("X-Session") != token
        ):
            return self.send_error(403)
        seen = time.time()
        try:
            n = int(self.headers["Content-Length"])
            if n > 50000000:
                raise ValueError("单次请求超过 50 MB")
            d = json.loads(self.rfile.read(n))
            res = True if d["op"] == "ping" else api(d)
            data = dump({"value": res})
        except Exception as e:
            data = dump({"error": str(e)[:500] or type(e).__name__})
        self.respond(data.encode(), "application/json")


def serve():
    global host, seen
    http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    host = "127.0.0.1:" + str(http.server_port)
    url = "http://" + host + "/"
    (DATA / "server.txt").write_text(url, encoding="ascii")
    seen = time.time()
    threading.Thread(target=schedule, daemon=True).start()
    if "--test" not in sys.argv:
        edge = (
            Path(
                os.environ.get(
                    "ProgramFiles(x86)",
                    os.environ.get("ProgramFiles", "C:/Program Files"),
                )
            )
            / "Microsoft/Edge/Application/msedge.exe"
        )
        if edge.exists():
            subprocess.Popen(
                [str(edge), "--app=" + url, "--window-size=1490,960", "--no-first-run"]
            )
        else:
            webbrowser.open(url)
    http.timeout = 2
    while (
        time.time() - seen < 150
        or active
        or timers()
        or any(x["state"] == "等待" for x in listjobs())
    ):
        http.handle_request()
    if engine:
        pool.submit(engine.close).result()


if __name__ == "__main__":
    import ctypes

    mutex = ctypes.windll.kernel32.CreateMutexW(
        None,
        False,
        "Local\\ScraplingStudio_"
        + hashlib.sha256(str(BASE).encode()).hexdigest()[:16]
        + ("-test" if "--test" in sys.argv else ""),
    )
    if ctypes.windll.kernel32.GetLastError() == 183:
        webbrowser.open((DATA / "server.txt").read_text())
    else:
        sys.stderr = open(DATA / "studio.log", "a", encoding="utf8", buffering=1)
        try:
            serve()
        except:
            traceback.print_exc()
