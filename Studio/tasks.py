from core import *
from browser import Browser
import sqlite3, uuid, traceback, shutil
from contextlib import contextmanager


@contextmanager
def db():
    con = sqlite3.connect(DATA / "studio.db", timeout=10)
    try:
        with con:
            yield con
    finally:
        con.close()


def dump(x):
    return json.dumps(x, ensure_ascii=False)


def uid():
    return uuid.uuid4().hex[:12]


with db() as con:
    con.executescript("""CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT);
    CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,updated REAL,state TEXT,body TEXT);
    UPDATE jobs SET state='暂停' WHERE state IN ('运行','等待','暂停中');""")


def put(k, v):
    with db() as c:
        c.execute("REPLACE INTO kv VALUES(?,?)", (k, dump(v)))


def get(k, default=None):
    with db() as c:
        r = c.execute("SELECT v FROM kv WHERE k=?", (k,)).fetchone()
    return json.loads(r[0]) if r else default


def listjobs():
    with db() as c:
        return [
            dict(id=i, state=s, **json.loads(v))
            for i, s, v in c.execute(
                "SELECT id,state,body FROM jobs ORDER BY updated DESC LIMIT 100"
            )
        ]


def job(i):
    with db() as c:
        s, v = c.execute("SELECT state,body FROM jobs WHERE id=?", (i,)).fetchone()
    return s, json.loads(v)


def save(i, s, b):
    with db() as c:
        c.execute("REPLACE INTO jobs VALUES(?,?,?,?)", (i, time.time(), s, dump(b)))


def new(c, prev=None):
    i = uid()
    urls = list(
        dict.fromkeys(
            [c["url"]]
            + [x.strip() for x in c.get("extra", "").splitlines() if x.strip()]
        )
    )
    save(
        i,
        "等待",
        dict(
            c=c,
            pending=[[u, 0] for u in urls],
            done=[],
            errors=[],
            count=0,
            prev=prev,
            stamp=time.strftime("%m-%d %H:%M"),
            log="",
        ),
    )
    if not prev and c.get("every", 0) > 0:
        put("timer:" + i, [time.time() + max(1, c["every"]) * 60, i])
    return i


def rows(i):
    if not re.fullmatch("[a-f0-9]{12}", i):
        raise ValueError("任务编号错误")
    path = DATA / "runs" / i
    return (
        [
            r
            for f in sorted(path.glob("*.json"))
            for r in json.loads(f.read_text(encoding="utf8"))
        ]
        if path.exists()
        else []
    )


def done(i, b, u, rr):
    folder = DATA / "runs" / i
    folder.mkdir(exist_ok=True, parents=True)
    p = folder / ("%05d.json" % len(b["done"]))
    p.with_suffix(".tmp").write_text(dump(rr), encoding="utf8")
    p.with_suffix(".tmp").replace(p)
    b["count"] += len(rr)
    b["done"].append(u)


def links(root, url, c, depth):
    if depth >= c["depth"]:
        return []
    options = []
    if c.get("detail") and depth == 0:
        options.append((c["detail"], depth + 1))
    if c.get("next"):
        options.append((c["next"], depth + 1))
    if c.get("all"):
        options.append(("a[href]", depth + 1))
    for s, d in options:
        for el in query(root, s):
            a = urldefrag(urljoin(url, el.get("href", "")))[0]
            if urlsplit(a).netloc != urlsplit(url).netloc or kind("", a) in (
                "文件",
                "图片",
                "视频",
                "音频",
            ):
                continue
            if c.get("include", "") in a and not (
                c.get("exclude") and c["exclude"] in a
            ):
                yield a, d


def download(u, c):
    if shutil.disk_usage(DATA).free < 300 * 1024**2:
        raise ValueError("磁盘剩余不足 300 MB")
    if u.startswith(DEMO):
        b, t = asset(u)
    else:
        b, u, t = fetch(u, int(c["mb"]) * 1024**2)
    ext = Path(urlsplit(u).path).suffix.lower()
    if (
        ext
        not in ".png .jpg .jpeg .avif .webp .gif .mp3 .7z .rar .flac .m4a .aac .opus .mp4 .wav .ogg .webm .pdf .txt .xlsx .csv .docx .zip .pptx".split()
        and not (u.startswith(DEMO) and ext == ".svg")
    ):
        ext = {
            "image/png": ".png",
            "image/jpeg": ".jpg",
            "image/webp": ".webp",
            "application/pdf": ".pdf",
        }.get(t.split(";")[0], ".bin")
    if c.get("ext") and ext[1:] not in c["ext"].lower().replace(".", "").split(","):
        return []
    if c.get("width") or c.get("height"):
        from PIL import Image

        with Image.open(io.BytesIO(b)) as im:
            if im.width < c["width"] or im.height < c["height"]:
                return []
    folder = DATA / "downloads" / ext[1:]
    folder.mkdir(exist_ok=True, parents=True)
    h = hashlib.sha256(b).hexdigest()
    n = re.sub(r"[^\w.-]", "_", Path(unquote(urlsplit(u).path)).stem)[:65]
    existing = next(folder.glob(h[:16] + "_*"), None)
    p = existing or folder / (h[:16] + "_" + n + ext)
    if not existing:
        p.write_bytes(b)
    return [[u, str(p), str(len(b)), h]]


active = {}
lock = threading.RLock()


def control(i, a):
    with lock:
        s, b = job(i)
        if a == "取消计划":
            put("timer:" + i, None)
            return
        if a == "重试失败" and i not in active:
            b["pending"] += [[u, d] for u, d, e in b["errors"]]
            b["errors"] = []
            save(i, "等待", b)
        elif a == "继续" and s in ("暂停", "停止", "达到上限") and i not in active:
            if s == "达到上限":
                b["c"]["limit"] += 50
                b["c"]["maxrows"] += 5000
            save(i, "等待", b)
        elif a in ("暂停", "停止"):
            if i in active:
                active[i] = a
            else:
                save(i, a, b)


def run(i):
    s, b = job(i)
    c = b["c"]
    browser = None
    try:
        save(i, "运行", b)
        if not c.get("download"):
            browser = Browser()
        start = time.time()
        while b["pending"] and not active[i]:
            if (
                len(b["done"]) + len(b["errors"]) >= c["limit"]
                or b["count"] >= c["maxrows"]
                or time.time() - start >= c["minutes"] * 60
            ):
                save(i, "达到上限", b)
                return
            u, depth = b["pending"][0]
            b["log"] = u
            save(i, "运行", b)
            for attempt in range(c["retry"] + 1):
                try:
                    if c.get("download"):
                        rr = download(u, c)
                    else:
                        if shutil.disk_usage(DATA).free < 300 * 1024**2:
                            raise ValueError("磁盘剩余不足 300 MB")
                        html, final = browser.visit(u, c)
                        root = Selector(html, url=final)._root
                        rr = [r + [final] for r in extract(root, final, c["group"])][
                            : max(0, c["maxrows"] - b["count"])
                        ]
                        seen = (
                            set(b["done"])
                            | {k[0] for k in b["pending"]}
                            | {k[0] for k in b["errors"]}
                        )
                        for a, d in links(root, final, c, depth):
                            if a not in seen and len(seen) < 2000:
                                b["pending"].append([a, d])
                                seen.add(a)
                    done(i, b, u, rr)
                    break
                except Exception as e:
                    if attempt == c["retry"] or re.search(
                        "HTTP (401|403|429)|robots.txt", str(e)
                    ):
                        b["errors"].append([u, depth, str(e)[:300]])
                        break
                    time.sleep(c["interval"] * (attempt + 1))
            b["pending"].pop(0)
            save(i, "运行", b)
            if b["pending"]:
                for _ in range(int(10 * c["interval"])):
                    if active[i]:
                        break
                    time.sleep(0.1)
        if b.get("prev"):
            prev = {tuple(r) for r in rows(b["prev"])}
            now = {tuple(r) for r in rows(i)}
            b["delta"] = [len(now - prev), len(prev - now)]
        save(i, active[i] or ("有失败" if b["errors"] else "完成"), b)
    except Exception as e:
        b["log"] = str(e)[:400]
        save(i, "暂停", b)
    finally:
        with lock:
            active.pop(i, None)
        if browser:
            try:
                browser.close()
            except:
                pass


def timers():
    with db() as c:
        return {
            k[6:]: json.loads(v)
            for k, v in c.execute(
                "SELECT k,v FROM kv WHERE k LIKE 'timer:%' AND v!='null'"
            )
        }


def schedule():
    while True:
        time.sleep(1)
        try:
            with lock:
                for i, (t, prev) in timers().items():
                    if time.time() >= t and job(prev)[0] in ["完成", "有失败"]:
                        c = job(i)[1]["c"]
                        put(
                            "timer:" + i,
                            [time.time() + max(1, c["every"]) * 60, new(c, prev)],
                        )
                if active:
                    continue
                with db() as c:
                    r = c.execute(
                        "SELECT id FROM jobs WHERE state='等待' ORDER BY updated LIMIT 1"
                    ).fetchone()
                if r:
                    active[r[0]] = ""
                    threading.Thread(target=run, args=(r[0],), daemon=True).start()
        except Exception:
            traceback.print_exc()
