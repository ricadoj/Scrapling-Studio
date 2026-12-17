from core import *
from playwright.sync_api import sync_playwright
import base64


class Browser:
    def __init__(self):
        self.pw = sync_playwright().start()
        self.browser = self.pw.chromium.launch(channel="msedge", headless=True)
        self.context = self.browser.new_context(
            viewport={"width": 1120, "height": 800},
            accept_downloads=False,
            service_workers="block",
        )
        self.context.route("**/*", self.route)
        self.page = self.context.new_page()
        self.page.on("popup", lambda p: p.close())
        self.url = ""

    def route(self, r):
        u = r.request.url
        try:
            if u.startswith(DEMO):
                b, t = asset(u)
                return r.fulfill(body=b, content_type=t)
            if r.request.resource_type in (
                "media",
                "websocket",
                "eventsource",
            ) or r.request.method not in ("GET", "HEAD", "OPTIONS"):
                return r.abort()
            if r.request.resource_type == "document":
                permit(u)
            else:
                check(u)
            r.continue_()
        except Exception:
            r.abort()

    def close(self):
        try:
            self.browser.close()
        finally:
            self.pw.stop()

    def visit(self, u, c):
        permit(u)
        p = self.page
        p.set_default_timeout(max(3, min(90, int(c.get("timeout", 25)))) * 1000)
        res = p.goto(u, wait_until="domcontentloaded")
        if res and res.status >= 400:
            raise ValueError("HTTP " + str(res.status))
        if c.get("wait"):
            p.locator(c["wait"]).first.wait_for()
        if c.get("click"):
            p.locator(c["click"]).first.click(timeout=5000)
        for i in range(min(int(c.get("scroll", 0)), 30)):
            p.evaluate("scrollTo(0, document.body.scrollHeight)")
            p.wait_for_timeout(600)
        p.wait_for_timeout(max(100, min(8000, int(c.get("delay", 450)))))
        p.evaluate("scrollTo(0,0)")
        self.url = p.url
        return p.content(), p.url

    def capture(self):
        p = self.page
        h = min(10000, max(800, p.evaluate("document.documentElement.scrollHeight")))
        return base64.b64encode(
            p.screenshot(
                full_page=True,
                type="jpeg",
                quality=82,
                clip=dict(x=0, y=0, width=1120, height=h),
                timeout=12000,
            )
        ).decode()
