() => {
  const list = [],
    items = [],
    regions = [];
  const http = (v) => {
    try {
      let u = new URL(v, document.baseURI);
      return v && /^https?:$/.test(u.protocol) && !u.username && !u.password
        ? u.href
        : "";
    } catch {
      return "";
    }
  };
  const short = (e) =>
    e.localName +
    [...e.classList]
      .filter(
        (x) =>
          /^[a-zA-Z_][\w-]*$/.test(x) &&
          ![
            "flex",
            "hidden",
            "block",
            "relative",
            "absolute",
            "group",
            "transition",
          ].includes(x),
      )
      .slice(0, 1)
      .map((x) => "." + x)
      .join("");
  function selector(e) {
    let path = [short(e)],
      p = e.parentElement;
    while (p && p !== document.body && path.length < 4) {
      path.unshift(short(p));
      if (p.matches('article,li,tr,figure,[class*="card"]')) break;
      p = p.parentElement;
    }
    return path.join(" > ");
  }
  function exact(e) {
    let path = [];
    while (e && e.localName !== "html") {
      let n = 1;
      for (let p = e.previousElementSibling; p; p = p.previousElementSibling)
        if (p.localName === e.localName) n++;
      path.unshift(e.localName + ":nth-of-type(" + n + ")");
      e = e.parentElement;
    }
    return path.join(" > ");
  }
  const labels = new Map();
  function info(e) {
    let tag = e.localName,
      txt = (
        e.getAttribute("aria-label") ||
        e.getAttribute("alt") ||
        e.innerText ||
        e.title ||
        ""
      )
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 500);
    let code = e.getAttribute("onclick") || "";
    let raw =
      e.getAttribute("href") ||
      e.getAttribute("data-href") ||
      code.match(
        /(?:location(?:\.href)?\s*=|(?:open|location\.assign)\s*\()\s*['"]([^'"]+)['"]/,
      )?.[1];
    let link = http(raw),
      src = http(
        e.currentSrc || e.getAttribute("data-src") || e.getAttribute("src"),
      );
    if (!src && e.classList.length)
      src = http(
        getComputedStyle(e).backgroundImage.match(
          /^url\(["']?(.*?)["']?\)$/,
        )?.[1],
      );
    return { tag, txt, link, src };
  }
  for (let el of document.body.querySelectorAll("*")) {
    if (list.length >= 18000) break;
    if (el.matches("script,style,template,noscript,svg *,br,option,meta,link"))
      continue;
    let r = el.getBoundingClientRect();
    if (
      r.width < 1 ||
      r.height < 1 ||
      r.bottom + scrollY < 0 ||
      r.left >= 1120 ||
      r.right < 0 ||
      r.y + scrollY >= 10000
    )
      continue;
    let cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    let index = list.length,
      meta = info(el),
      anc = el.parentElement;
    while (anc && !labels.has(anc)) anc = anc.parentElement;
    labels.set(el, index);
    items.push(el);
    let item = {
      ...meta,
      box: [r.x + scrollX, r.y + scrollY, r.width, r.height],
      sel: selector(el),
      parent: labels.get(anc) ?? -1,
      control:
        el.matches(
          "summary,button:not([type=submit]),[role=button],input[type=button],[aria-expanded]",
        ) && !el.closest("form"),
      card: el.matches('article,li,tr,figure,[class*="card"]'),
      leaf: !el.children.length || el.matches("p,h1,h2,h3,h4,pre,td,th"),
      z: parseInt(cs.zIndex) || 0,
    };
    list.push(item);
  }
  return { list, items, exact };
};
