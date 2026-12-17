const $ = (s) => document.getElementById(s),
  esc = (x) =>
    String(x ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;"),
  copy = structuredClone;
let page,
  group,
  raw = [],
  result = [],
  heads = [],
  mode = 1,
  config = {
    extra: "",
    detail: "",
    next: "",
    all: false,
    limit: 5,
    depth: 4,
    maxrows: 5000,
    minutes: 15,
    retry: 1,
    interval: 2,
    timeout: 25,
    delay: 450,
    scroll: 0,
    click: "",
    wait: "",
    include: "",
    exclude: "",
    mb: 20,
    every: 0,
  },
  projects = {},
  draft,
  clean = [],
  sort = -1,
  desc = false,
  num = 0,
  jobList = [],
  jobView = false,
  chosen = -1,
  point,
  picking = true,
  timer,
  view = "",
  edits = {},
  requestId = 0,
  loading = false,
  undo = [];
const types = [
  "文本",
  "标识符",
  "数值",
  "金额",
  "数值＋单位",
  "日期",
  "图片",
  "链接",
  "视频",
  "音频",
  "文件",
  "布尔值",
  "未知",
];
function msg(t) {
  clearTimeout(timer);
  let el = $("toast");
  ($("dialog").open ? $("dialog") : document.body).append(el);
  el.textContent = t;
  el.hidden = false;
  timer = setTimeout(() => (el.hidden = true), 4600);
}
async function api(op, d = {}) {
  let r = await fetch("/api", {
    method: "POST",
    headers: { "X-Session": "__TOKEN__", "Content-Type": "application/json" },
    body: JSON.stringify({ op, frameId: page?.frame, ...d }),
  });
  if (!r.ok) throw Error("服务返回 " + r.status);
  let a = await r.json();
  if (a.error) throw Error(a.error);
  return a.value;
}
window.onunhandledrejection = (e) => {
  msg(e.reason.message || String(e.reason));
  console.error(e.reason);
};
function dlg(t, h) {
  $("dt").textContent = t;
  $("content").innerHTML = h;
  $("dialog").showModal();
}
function closeDlg() {
  $("dialog").close();
}
$("dialog").onclose = () => (view = "");
const btn = (s, f, c = "") =>
    '<button class="' +
    c +
    '" onclick="' +
    esc(f) +
    '">' +
    esc(s) +
    "</button>",
  ops = (list, v) =>
    list
      .map(
        (t) =>
          "<option " + (v === t ? "selected" : "") + ">" + esc(t) + "</option>",
      )
      .join(""),
  input = (k, label, v = "", type = "text") =>
    "<label>" +
    esc(label) +
    '<input class="full" type="' +
    type +
    '" id="' +
    k +
    '" value="' +
    esc(v) +
    '"></label>',
  val = (k) => $(k).value;
const panels = [
  ["work", "◫", "探索工作台"],
  ["projects", "▤", "我的项目"],
  ["flow", "⚙", "采集设置"],
  ["workflow", "⇄", "工作流"],
  ["map", "☷", "资源地图"],
  ["import", "＋", "导入数据"],
  ["jobs", "◷", "任务与计划"],
  ["data", "▥", "数据中心"],
  ["download", "⇩", "下载资源"],
  ["learn", "◇", "学习中心"],
  ["settings", "⚙", "系统设置"],
];
$("side").innerHTML = panels
  .map(
    ([id, i, n], j) =>
      (j === 3
        ? "<small>数据管理</small>"
        : j === 6
          ? "<small>工具</small>"
          : "") +
      "<button onclick=\"panel('" +
      id +
      "')\"><span>" +
      i +
      "</span>" +
      n +
      "</button>",
  )
  .join("");
function theme() {
  document.body.classList.toggle("dark");
  localStorage.theme = document.body.className;
}
document.body.className = localStorage.theme || "";
function modes(n) {
  mode = n;
  $("modes").innerHTML = ["小白模式", "专业模式", "开发者模式"]
    .map((t, i) => btn(t, "modes(" + i + ")", n === i ? "active" : ""))
    .join("");
  if (group) edit();
}
function hint(t) {
  $("hint").textContent = t;
}
function reset() {
  selectId++;
  clearTimeout(draftSave.t);
  clean = [];
  undo = [];
  edits = {};
  sort = -1;
  desc = false;
  $("search").value = "";
  $("boxes").innerHTML = "";
  jobView = false;
  chosen = -1;
}
let tool = "browse",
  trail = [],
  at = -1,
  match = null,
  dragStart = null,
  selectId = 0;
const isURL = (s) => /^https?:\/\/[^\s]+$/i.test(s);
const isFile = (s) =>
  /\.(?:7z|zip|rar|csv|txt|pdf|docx?|xlsx?|pptx?|mp3|wav|m4a|ogg|flac|aac|mp4|webm|gif|png|webp|jpe?g|avif|svg)(?:[?#]|$)/i.test(
    s,
  );
function linkCell(x, j, i) {
  return isURL(x)
    ? btn(
        isFile(x) ? "文件 ↗" : "打开 ↗",
        "goResult(" + j + "," + i + ")",
        "linkcell",
      ) + esc(x.slice(0, 120))
    : esc(x.slice(0, 300));
}
function goResult(j, i) {
  destination(result[j].v[i]);
}
function toolHint() {
  hint(
    {
      browse: "点卡片或链接进入详情，普通展开按钮可交互。用上方箭头返回。",
      extract: "点击图文匹配同类，或只提取当前一项。",
      region: "按住鼠标拖出矩形，预览区域内的文字、链接和媒体地址。",
    }[tool],
  );
}
function setTool(n) {
  tool = n;
  selectId++;
  point = null;
  match = null;
  $("boxes").innerHTML = "";
  $("tools").innerHTML = [
    ["browse", "浏览"],
    ["extract", "提取"],
    ["region", "框选"],
  ]
    .map(([id, t]) => btn(t, 'setTool("' + id + '")', n === id ? "active" : ""))
    .join("");
  $("shot").style.cursor = tool === "browse" ? "pointer" : "crosshair";
  toolHint();
  arrows();
}
function arrows() {
  $("back").disabled = at <= 0 || loading;
  $("forward").disabled = at >= trail.length - 1 || loading;
}
function remember() {
  if (at >= 0 && page && !jobView)
    trail[at] = {
      url: page.url,
      scroll: $("viewport").scrollTop,
      index: page.groups.indexOf(group),
      clean: copy(clean),
      group: copy(group),
      edits: copy(edits),
      search: val("search"),
      sort,
      desc,
    };
}
async function travel(delta) {
  const target = at + delta;
  if (target >= 0 && target < trail.length)
    await openPage(null, target, trail[target].url);
}
function reloadPage() {
  if (page) openPage(null, at, page.url);
  else openPage();
}
function loadMore() {
  if (page) openPage(null, at, page.url, "more");
}
function showEntries() {
  let e = $("entries");
  e.hidden = !page.hints?.length;
  e.innerHTML =
    "<b>资源入口</b>" +
    page.hints
      .slice(0, 5)
      .map((x, i) => btn(x.label.slice(0, 28), "followEntry(" + i + ")"))
      .join("") +
    (page.hints.length > 5
      ? btn("更多 " + page.hints.length, "moreEntries()")
      : "");
}
function moreEntries() {
  dlg(
    "资源入口",
    page.hints
      .map(
        (e, i) =>
          '<div class="box">' +
          btn(e.label.slice(0, 45), "closeDlg();followEntry(" + i + ")") +
          "<p>" +
          esc(e.url) +
          "</p></div>",
      )
      .join(""),
  );
}
function followEntry(i) {
  destination(page.hints[i].url);
}
function external(u) {
  if (isURL(u)) window.open(u, "_blank", "noopener,noreferrer");
}
function destination(u) {
  if (!isURL(u)) return msg("未找到可打开的网址");
  if (isFile(u)) {
    dlg(
      "文件链接",
      "<p>" +
        esc(u) +
        '</p><div class="row wrap">' +
        btn("选择下载", "downloadDlg(" + JSON.stringify(u) + ")", "main") +
        btn("浏览器打开", "external(" + JSON.stringify(u) + ")") +
        "</div>",
    );
    return;
  }
  if (new URL(u).origin !== new URL(page.url).origin) {
    dlg(
      "外部网站",
      "<p>即将访问 " +
        esc(new URL(u).hostname) +
        '。网盘或需要登录的页面请用浏览器打开。</p><div class="tip">' +
        esc(u) +
        '</div><div class="row wrap mt">' +
        btn("在浏览器中打开", "external(" + JSON.stringify(u) + ")", "main") +
        btn("在工作台探索", "closeDlg();navigate(" + JSON.stringify(u) + ")") +
        btn(
          "复制网址",
          "navigator.clipboard.writeText(" +
            JSON.stringify(u) +
            ').then(()=>msg("已复制"))',
        ) +
        "</div>",
    );
  } else navigate(u);
}
function navigate(u) {
  setTool("browse");
  return openPage(null, null, u);
}
async function openPage(
  project = null,
  target = null,
  direct = null,
  action = "open",
) {
  if (loading) return;
  let url = direct || project?.url || val("url").trim();
  if (!url) return msg("请输入网址");
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  remember();
  selectId++;
  loading = true;
  arrows();
  $("status").textContent = "正在加载并识别网页…";
  hint("正在加载，请稍候…");
  let cfg = project?.config || config;
  try {
    const request = { ...cfg, url };
    if (direct) {
      request.click = "";
      request.wait = "";
      request.scroll = 0;
    }
    const p = await api(action, {
      ...request,
      ...(action === "activate" ? point : {}),
    });
    let restore = target !== null && action === "open" ? trail[target] : null;
    let top = target === at ? $("viewport").scrollTop : restore?.scroll || 0;
    if (target === null) {
      trail.splice(at + 1);
      trail.push({ url: p.url });
      if (trail.length > 40) trail.shift();
      at = trail.length - 1;
    } else at = target;
    config = copy(cfg);
    page = p;
    $("url").value = p.url;
    $("shot").src = "data:image/jpeg;base64," + p.img;
    point = null;
    match = null;
    await $("shot").decode();
    $("viewport").scrollTop = top;
    $("status").textContent =
      (p.url.startsWith("https://studio.example/") ? "本地练习" : "在线页面") +
      " · " +
      p.title.slice(0, 48) +
      " · " +
      p.groups.length +
      " 组内容";
    let i = 0;
    if (project) {
      page.groups.unshift(copy(project.group));
      modes(project.mode ?? 1);
    }
    if (restore?.group) {
      let j = page.groups.findIndex((x) => x.sel === restore.group.sel);
      if (j >= 0) {
        i = j;
        page.groups[i] = restore.group;
      } else page.groups.unshift(restore.group);
    }
    showEntries();
    await select(i, project?.clean || restore?.clean || []);
    if (restore) {
      edits = restore.edits;
      sort = restore.sort;
      desc = restore.desc;
      $("search").value = restore.search;
      render();
    }
    if (p.hints?.length && tool === "browse")
      hint(
        "已找到 " + p.hints.length + " 个可能的资源入口，可直接点上方按钮。",
      );
  } catch (e) {
    $("status").textContent = "操作未完成 · 检查地址或访问规则";
    hint(e.message);
    msg(e.message);
    if (page) $("url").value = page.url;
  } finally {
    loading = false;
    arrows();
  }
}
function coords(e) {
  let el = $("shot"),
    r = el.getBoundingClientRect();
  return {
    x: Math.max(
      0,
      Math.min(
        el.naturalWidth,
        ((e.clientX - r.x) * el.naturalWidth) / r.width,
      ),
    ),
    y: Math.max(
      0,
      Math.min(
        el.naturalHeight,
        ((e.clientY - r.y) * el.naturalHeight) / r.height,
      ),
    ),
  };
}
function rect(a, b) {
  return [
    Math.min(a.x, b.x),
    Math.min(a.y, b.y),
    Math.abs(a.x - b.x),
    Math.abs(a.y - b.y),
  ];
}
function drawBoxes(boxes) {
  let h = $("shot").naturalHeight,
    w = $("shot").naturalWidth;
  $("boxes").innerHTML = boxes
    .map(
      ([x, y, a, b]) =>
        '<div style="left:' +
        (x * 100) / w +
        "%;top:" +
        (y * 100) / h +
        "%;width:" +
        (a * 100) / w +
        "%;height:" +
        (b * 100) / h +
        '%"></div>',
    )
    .join("");
}
$("shot").onpointerdown = (e) => {
  if (tool === "region" && !loading && e.button === 0) {
    dragStart = coords(e);
    e.target.setPointerCapture(e.pointerId);
    e.preventDefault();
  }
};
$("shot").onpointermove = (e) => {
  if (dragStart) drawBoxes([rect(dragStart, coords(e))]);
};
$("shot").onpointercancel = () => (dragStart = null);
$("shot").onpointerup = async (e) => {
  if (!dragStart) return;
  let area = rect(dragStart, coords(e));
  dragStart = null;
  if (area[2] < 6 || area[3] < 6) return msg("请拖动鼠标框选一个区域");
  let id = ++selectId;
  const data = await api("region", { rect: area });
  if (id !== selectId) return;
  if (!data.length) {
    hint("框内没有识别到内容，请扩大范围。");
    return;
  }
  reset();
  jobView = true;
  raw = data;
  group = {
    title: "框选快照",
    fields: ["类型", "内容", "地址"].map((name, i) => ({
      name,
      sel: "",
      attr: "",
      sample: data[0][i],
      on: true,
      type: i === 2 ? "链接" : "文本",
    })),
  };
  drawBoxes([area]);
  edit();
  render();
  hint(
    "框选得到 " +
      data.length +
      " 条记录，可在下方筛选、下载或导出。框选只针对当前画面。",
  );
};
$("shot").onclick = async (e) => {
  if (loading || tool === "region" || !page) return;
  point = { ...coords(e), up: 0 };
  await pick();
};
function upPick() {
  if (!point) return msg("先选择元素");
  point.up++;
  pick();
}
async function pick() {
  let id = ++selectId;
  let found = await api("pick", point);
  if (id !== selectId) return;
  match = found;
  if (tool === "browse") {
    if (match.link) return destination(match.link);
    if (match.control) return openPage(null, at, page.url, "activate");
    if (match.src) return destination(match.src);
    $("hint").innerHTML =
      "该位置没有链接。" + btn("提取这个元素", "toolExtract()");
    return;
  }
  drawBoxes(match.box);
  $("hint").innerHTML =
    '<div class="row wrap"><b>' +
    match.box.length +
    " 处 · " +
    esc((match.txt || match.tag).slice(0, 36)) +
    "</b>" +
    (match.link ? btn("打开链接", "destination(match.link)") : "") +
    btn("提取同类", "pickGroup()", "main") +
    btn("仅此项", "pickGroup(true)") +
    (match.link ? btn("同类链接入队", "queueSimilar()") : "") +
    (match.container ? btn("整组卡片", "cardGroup()") : "") +
    (jobView ? "" : btn("加入字段", "pickField()")) +
    btn("选父级", "upPick()") +
    "</div>";
}
function toolExtract() {
  let p = point;
  setTool("extract");
  point = p;
  pick();
}
function matchedGroup(single = false) {
  const f = (name, attr = "", type = "文本") => ({
    name,
    attr,
    type,
    sel: "",
    on: true,
  });
  let fields = match.link
    ? [f("标题"), f("地址", match.attr, "链接")]
    : match.src
      ? [f("资源地址", match.attr, "链接"), f("说明", "alt")]
      : [f("文本")];
  return {
    title: single ? "当前项" : "同类 · " + match.tag,
    sel: single ? match.exact : match.sel,
    fields,
  };
}
async function pickGroup(single = false) {
  let g = matchedGroup(single);
  page.groups.push(g);
  await select(page.groups.length - 1);
  if (!raw.length) hint("静态规则未匹配到内容，可改用框选保存可见信息。");
  else hint("已提取 " + raw.length + " 条。下方结果中的地址可以直接打开。");
}
function cardGroup() {
  let i = page.groups.findIndex(
    (g) =>
      match.container.endsWith(g.sel) ||
      g.sel.endsWith(match.container.split(" > ").pop()),
  );
  if (i !== -1) return select(i);
  page.groups.push({
    title: "整组卡片",
    sel: match.container,
    fields: [
      { name: "卡片正文", attr: "", sel: "", type: "文本", on: true },
      { name: "链接", attr: "href", sel: "a[href]", type: "链接", on: true },
    ],
  });
  select(page.groups.length - 1);
}
function pickField() {
  fieldEdit(-1, {
    name: match.link ? "地址" : match.tag,
    attr: match.attr,
    sel: match.sel.split(" > ").pop(),
  });
}
async function queueSimilar() {
  const r = await api("test", { group: matchedGroup() });
  const links = Array.from(
    new Set(
      r
        .map((x) => x[1])
        .filter(
          (u) =>
            isURL(u) &&
            !isFile(u) &&
            new URL(u).origin === new URL(page.url).origin,
        ),
    ),
  );
  if (!links.length) return msg("没有可加入的同站详情链接");
  dlg(
    "批量详情页",
    "<p>共 " +
      links.length +
      ' 个同站网址。将打开选中项并把其余网址写入批量起始列表，替换旧列表。请在详情页选好字段后再开始采集。</p><textarea id="queue"></textarea><p>' +
      btn("打开详情并准备队列", "applyQueue()", "main") +
      "</p>",
  );
  $("queue").value = links.join("\n");
}
async function applyQueue() {
  let a = val("queue")
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => isURL(s) && new URL(s).origin === new URL(page.url).origin);
  if (!a.length) return msg("需要同站网址");
  let u = a.includes(match.link) ? match.link : a[0];
  closeDlg();
  let old = page;
  await navigate(u);
  if (old === page) return;
  config.extra = a.filter((x) => x !== u).join("\n");
  config.limit = Math.min(2000, a.length);
  config.every = 0;
  config.next = config.detail = config.click = config.wait = "";
  config.all = false;
  draftSave();
  hint("批量列表已准备 · " + a.length + " 个地址。请核对字段，再点开始采集。");
}

function chips() {
  $("chips").innerHTML =
    page.groups
      .map((g, i) =>
        btn(
          g.title + "  " + (g.count ?? ""),
          "select(" + i + ")",
          group === g ? "active" : "",
        ),
      )
      .join("") + btn("＋ 自定义", "custom()");
}
async function select(i, rules = []) {
  reset();
  clean = copy(rules);
  group = page.groups[i];
  raw = [];
  chips();
  toolHint();
  await test();
}
function custom() {
  page.groups.push({
    title: "自定义",
    sel: "body",
    fields: [{ name: "正文", on: true, type: "文本", sel: "", attr: "" }],
  });
  select(page.groups.length - 1);
  modes(1);
}
async function test() {
  if (jobView) return;
  let n = ++requestId;
  let r = await api("test", { group });
  if (n !== requestId || jobView) return;
  raw = r;
  group.count = r.length;
  group.fields.forEach(
    (f, i) => (f.sample = r.find((x) => x[i])?.[i]?.slice(0, 100) || ""),
  );
  chips();
  edit();
  render();
  draftSave();
}
function draftSave() {
  clearTimeout(draftSave.t);
  if (!group || jobView || !page) return;
  draftSave.t = setTimeout(() => {
    if (!jobView) api("draft", { draft: projectObj() });
  }, 600);
}
function edit() {
  let fs = group.fields;
  $("fieldTitle").textContent = jobView
    ? "历史字段"
    : ["保留哪些内容？", "动态字段", "规则编辑器"][mode];
  $("fieldCount").textContent =
    fs.filter((f) => f.on).length + " / " + fs.length;
  let out = "";
  if (mode === 2 && !jobView) {
    out =
      '<small>JSON 规则 · sel 支持 CSS 或 xpath: 前缀</small><textarea id="json" class="mono" spellcheck="false" style="height:190px">' +
      esc(JSON.stringify(group, null, 2)) +
      '</textarea><div class="row">' +
      btn("测试规则", "jsonTest()", "main") +
      btn("选择器测试", "ruleTest()") +
      btn("Python 源码", 'exportData("py")') +
      '</div><div class="tip mt">原始字段保留在规则中。Python 导出适用于静态单页，不包含清洗和翻页。</div>';
  } else {
    if (mode && !jobView)
      out =
        '<div class="row"><input class="space mono" id="area" aria-label="重复区域选择器" value="' +
        esc(group.sel) +
        '">' +
        btn("测试区域", "areaTest()") +
        "</div>";
    out += fs
      .map((f, i) => {
        let check =
          '<input aria-label="保留列" type="checkbox" ' +
          (f.on ? "checked" : "") +
          ' onchange="group.fields[' +
          i +
          '].on=this.checked;edit();render();draftSave()">';
        return mode
          ? '<div class="field">' +
              check +
              '<div><input aria-label="字段名称" value="' +
              esc(f.name) +
              '" onchange="group.fields[' +
              i +
              '].name=this.value;render();draftSave()"><small title="' +
              esc(f.sample) +
              '">' +
              esc(f.sample || "—") +
              '</small></div><select aria-label="数据类型" onchange="group.fields[' +
              i +
              '].type=this.value;draftSave()">' +
              ops(types, f.type) +
              "</select>" +
              (jobView ? "" : btn("···", "fieldEdit(" + i + ")")) +
              "</div>"
          : "<label>" +
              check +
              esc(f.name) +
              "<small>" +
              esc(f.sample) +
              "</small></label>";
      })
      .join("");
    out +=
      '<div class="row mt">' +
      btn("全选", "toggleAll(true)") +
      btn("清空选择", "toggleAll(false)") +
      (!jobView && mode ? btn("＋ 字段", "fieldEdit(-1)") : "") +
      "</div>";
    out +=
      '<div class="tip mt">' +
      (jobView
        ? "历史快照 · 重新选择上方分类返回网页数据。"
        : mode
          ? "点击 ··· 编辑选择器和属性。类型仅作标注，转换请使用清洗规则。"
          : "勾选要保留的字段，结果会同步更新。") +
      "</div>";
  }
  $("fields").innerHTML = out;
}
function toggleAll(v) {
  group.fields.forEach((f) => (f.on = v));
  edit();
  render();
  draftSave();
}
async function areaTest() {
  let s = val("area");
  await api("test", { group: { ...group, sel: s, skip: 0 } });
  group.sel = s;
  group.skip = 0;
  await test();
}
async function jsonTest() {
  let g = JSON.parse(val("json"));
  if (!g.fields?.length || !g.sel) throw Error("需要 sel 和 fields");
  await api("test", { group: g });
  Object.assign(group, g);
  await test();
}
function ruleTest() {
  dlg(
    "选择器测试",
    '<input id="expr" class="full" value="' +
      esc(group.sel) +
      '"><p>' +
      btn("测试前 20 条", "tryRule()", "main") +
      '</p><pre id="ruleout"></pre>',
  );
}
async function tryRule() {
  $("ruleout").textContent = (await api("rule", { sel: val("expr") })).join(
    "\n\n",
  );
}
function fieldEdit(i, def) {
  chosen = i;
  let f = def || group.fields[i] || { name: "新字段", sel: "", attr: "" };
  dlg(
    "提取字段",
    '<div class="form">' +
      input("fname", "列名", f.name) +
      input("attr", "属性 · 留空提取文字", f.attr) +
      "</div><p>" +
      input("sel", "相对选择器 · 留空表示当前区域", f.sel) +
      '</p><p class="tip">示例：img 配合 src 获取图片；a 配合 href 获取链接；xpath:.//time 提取时间。属性支持 html、raw、tag。</p><div class="row">' +
      btn("应用并验证", "applyField()", "main") +
      (i >= 0 ? btn("删除字段", "applyField(true)") : "") +
      "</div>",
  );
}
async function applyField(del = false) {
  let g = copy(group),
    f = {
      name: val("fname") || "新字段",
      attr: val("attr"),
      sel: val("sel"),
      on: true,
      type: "文本",
    };
  if (del) {
    g.fields.splice(chosen, 1);
    clean = clean
      .filter((r) => +r.i !== chosen)
      .map((r) => ({ ...r, i: +r.i > chosen ? +r.i - 1 : r.i }));
  } else if (chosen < 0) g.fields.push(f);
  else g.fields[chosen] = f;
  if (!g.fields.length) return msg("请保留至少一个字段");
  await api("test", { group: g });
  Object.assign(group, g);
  closeDlg();
  await test();
}
async function source() {
  dlg("网页源码 · 前 50 万字符", "<pre>" + esc(await api("source")) + "</pre>");
}
function snapshot() {
  undo.push(copy({ edits, clean }));
  if (undo.length > 20) undo.shift();
}
function restore() {
  if (!undo.length) return msg("暂无可撤销操作");
  ({ edits, clean } = undo.pop());
  render();
  draftSave();
}
function render(p = 0) {
  if (!group) return;
  num = p;
  let fields = group.fields.map((f, i) => ({ ...f, i })).filter((f) => f.on);
  heads = fields.map((f) => f.name);
  let q = val("search").toLowerCase();
  result = raw.map((r, id) => ({
    id,
    v: r.map((x, j) => edits[id + ":" + j] ?? x),
  }));
  for (let rule of clean) {
    let { i, act, a, b } = rule;
    i = +i;
    let seen = new Set(),
      rx = act === "正则提取" ? new RegExp(a) : null;
    result = result.filter(({ v }) => {
      let x = v[i] || "",
        n = parseFloat(x.replace(/[,￥¥$€]/g, ""));
      switch (act) {
        case "去重":
          if (seen.has(x)) return false;
          seen.add(x);
          break;
        case "包含":
          return x.includes(a);
        case "排除":
          return !x.includes(a);
        case "等于":
          return x === a;
        case "大于":
          return n > Number(a);
        case "小于":
          return n < Number(a);
        case "跳过空值":
          return !!x.trim();
        case "填充空值":
          if (!x) v[i] = a;
          break;
        case "替换":
          v[i] = x.replaceAll(a, b);
          break;
        case "正则提取":
          v[i] = x.match(rx)?.[0] || "";
          break;
        case "去空白":
          v[i] = x.trim().replace(/\s+/g, " ");
          break;
        case "转数字":
          if (isFinite(n)) v[i] = String(n * (x.includes("万") ? 10000 : 1));
          break;
        case "乘系数":
          if (isFinite(n)) v[i] = String(n * Number(a)) + b;
          break;
        case "拆分":
          v[i] = x.split(a)[Number(b) || 0] || "";
          break;
        case "拼接列":
          v[i] = x + b + (v[Number(a) - 1] || "");
          break;
        case "日期":
          if (!isNaN(Date.parse(x)))
            v[i] = new Date(x).toISOString().slice(0, 10);
          break;
      }
      return true;
    });
  }
  result = result
    .map(({ id, v }) => ({ id, v: fields.map((f) => v[f.i] ?? "") }))
    .filter((r) => r.v.some((x) => x.toLowerCase().includes(q)));
  if (sort >= 0 && sort < heads.length)
    result.sort(
      (a, b) =>
        a.v[sort].localeCompare(b.v[sort], "zh", { numeric: true }) *
        (desc ? -1 : 1),
    );
  $("count").textContent = result.length + " 行 × " + heads.length + " 列";
  $("table").innerHTML =
    "<table><tr><th>#</th>" +
    heads
      .map(
        (t, i) =>
          '<th onclick="order(' +
          i +
          ')">' +
          esc(t) +
          (sort === i ? (desc ? " ↓" : " ↑") : "") +
          "</th>",
      )
      .join("") +
    "</tr>" +
    result
      .slice(p * 50, p * 50 + 50)
      .map(
        ({ v, id }, j) =>
          "<tr><td>" +
          (p * 50 + j + 1) +
          "</td>" +
          v
            .map(
              (x, i) =>
                '<td title="' +
                esc(x.slice(0, 300)) +
                '" ondblclick="cell(' +
                id +
                "," +
                fields[i].i +
                ')">' +
                linkCell(x, p * 50 + j, i) +
                "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</table>";
  $("pages").innerHTML =
    "<small>点击表头排序 · 双击单元格修改原值 · " +
    clean.length +
    " 条清洗规则 · 第 " +
    (p + 1) +
    ' 页</small><div class="row">' +
    btn("撤销", "restore()") +
    (p ? btn("上一页", "render(" + (p - 1) + ")") : "") +
    (result.length > (p + 1) * 50
      ? btn("下一页", "render(" + (p + 1) + ")")
      : "") +
    "</div>";
}
function order(i) {
  desc = sort === i ? !desc : false;
  sort = i;
  render();
}
function cell(id, i) {
  let k = id + ":" + i,
    v = prompt("编辑该原始值，随后重新应用清洗规则", edits[k] ?? raw[id][i]);
  if (v !== null) {
    snapshot();
    edits[k] = v;
    render(num);
  }
}

const specs = {
  limit: "最大页数 / 文件数",
  depth: "最大链接深度",
  maxrows: "记录上限",
  minutes: "最长运行（分钟）",
  interval: "间隔（秒，至少 1）",
  retry: "重试次数",
  timeout: "页面超时（秒）",
  delay: "加载后等待（毫秒）",
  scroll: "滚动次数",
  every: "每隔几分钟重复（0 关闭）",
  next: "下一页 CSS",
  detail: "首层详情链接 CSS",
  include: "子链接必须包含",
  exclude: "子链接排除",
  wait: "等待出现的 CSS",
  click: "加载后点击一次 CSS",
};
function controls(s) {
  return Object.entries(s)
    .map(([k, t]) =>
      input(
        "c_" + k,
        t,
        config[k],
        typeof config[k] === "number" ? "number" : "text",
      ),
    )
    .join("");
}
function conf(s) {
  for (let k of Object.keys(s))
    config[k] =
      typeof config[k] === "number"
        ? Number(val("c_" + k))
        : val("c_" + k).trim();
}
function projectObj() {
  return copy({ group, config, mode, clean, url: page.url });
}
async function saveProject() {
  if (!group || jobView) return msg("请选择网页数据区域");
  let n = prompt("项目名称 · 同名会覆盖", page.title || group.title);
  if (!n || ["__proto__", "constructor", "prototype"].includes(n)) return;
  projects[n] = projectObj();
  await api("save", { projects });
  msg("项目已保存");
}
function openSaved(i) {
  closeDlg();
  openPage(i === -1 ? draft : Object.values(projects)[i]);
}
function projectConfig(i) {
  closeDlg();
  config = copy(jobList[i].c);
  openPage({
    url: config.url,
    config,
    clean: config.clean,
    group: config.group,
  });
}
async function panel(id) {
  view = id;
  if (id === "workflow") return workflow();
  if (id === "map") return resourceMap();
  if (id === "import") return importDialog();
  if (id === "work") {
    window.scrollTo(0, 0);
    return;
  }
  if (id === "flow")
    return dlg(
      "采集设置",
      '<div class="tip">当前规则 → 逐页提取 → 本地保存 → 查看结果时清洗。留空链接选择器只采集起始页。仅跟进同站链接，最多 2000 个地址。定时任务保留后台服务。</div><p>批量起始网址，每行一个，追加到当前地址之后</p><textarea id="extra">' +
        esc(config.extra) +
        '</textarea><div class="form mt">' +
        controls(specs) +
        '</div><p><label><input type="checkbox" id="all" ' +
        (config.all ? "checked" : "") +
        '> 跟进所有同站页面链接（请限制深度）</label></p><div class="row wrap">' +
        btn("自动填写常用下一页", "nextDefault()") +
        btn("保存设置", "saveFlow()", "main") +
        btn("保存并重新探索", "saveFlow(true)") +
        "</div>",
    );
  if (id === "projects") {
    let s = await api("state");
    draft = s.draft;
    projects = s.projects;
    return dlg(
      "我的项目",
      (draft ? btn("恢复最近一次草稿", "openSaved(-1)") : "") +
        Object.keys(projects)
          .map(
            (k, i) =>
              '<div class="box between">' +
              esc(k) +
              btn("重新加载", "openSaved(" + i + ")") +
              "</div>",
          )
          .join("") +
        '<div class="tip mt">项目保存网址、采集参数、字段和清洗规则。实际批量结果可在数据中心查看。</div>',
    );
  }
  if (id === "jobs" || id === "data") {
    dlg(
      id === "jobs" ? "任务与计划" : "数据中心",
      '<div class="between">' +
        btn("打开数据目录", 'api("folder")') +
        btn("刷新", "jobs()") +
        '</div><div id="jobs"></div>',
    );
    return jobs();
  }
  if (id === "learn")
    return dlg(
      "学习中心 · 从网页到数据",
      [
        [
          "01　网页与标签",
          "先切换到山野影集。一个 article 代表一张卡片，img 是图片，h3 是标题。在预览栏切到提取，点击标题，观察虚线框。",
        ],
        [
          "02　CSS 选择器",
          "专业模式将区域填为 article。选字段 ···，相对选择器填 h3，属性留空。取图片时填 img 和 src。",
        ],
        [
          "03　XPath",
          "选择器以 xpath: 开头。例如 xpath://article 表示所有卡片，字段 xpath:.//b 表示卡片中的收藏数。",
        ],
        [
          "04　清洗与正则",
          "选择实验记录，选择第二列，添加正则提取，参数填 [0-9.]+。3.72V 将得到 3.72。",
        ],
        [
          "05　Python 与 Scrapling",
          "开发者模式可查看规则。真实网址可导出静态 Python 脚本。for 循环逐条遍历匹配区域，print 输出记录。",
        ],
        [
          "06　公开练习站",
          "切换到名言，选择重复区 div.quote。配置下一页 .next a，最大页数 2。启动后去任务与计划查看 20 条记录。",
        ],
        [
          "07　动态页面",
          "若内容延迟出现，在采集设置中填写等待元素或滚动次数，再重新探索。浏览器只允许只读请求，无法适配所有站点。",
        ],
        [
          "08　数据与权限",
          "只访问获准采集的内容。检查请求频率、范围、目录及个人信息。不要把敏感数据发给在线模型。",
        ],
      ]
        .map(
          ([t, x]) =>
            '<details class="box"><summary>' +
            t +
            "</summary><p>" +
            x +
            "</p></details>",
        )
        .join(""),
    );
  if (id === "settings") {
    let s = await api("state");
    return dlg(
      "系统设置",
      '<div class="row">' +
        btn("切换明暗主题", "theme()") +
        btn("打开数据目录", 'api("folder")') +
        "</div><p>" +
        esc(s.path) +
        '</p><h3>AI · 兼容 Chat Completions</h3><div class="tip">仅在点击发送时调用。密钥保存在 Windows 凭据管理器。今日 ' +
        (s.usage.calls || 0) +
        " 次请求，接口报告 " +
        (s.usage.tokens || 0) +
        ' Token。单次最多输出 350 Token。</div><div class="form mt">' +
        input("base", "接口地址（含 /v1）", s.ai.base || "") +
        input("model", "模型名称", s.ai.model || "") +
        input("key", "密钥 · 空白保留原密钥", "", "password") +
        input("budget", "每日调用上限", s.ai.budget ?? 10, "number") +
        "</div><p>" +
        btn("保存 AI 设置", "saveAI()", "main") +
        "</p>",
    );
  }
  if (!group) return msg("请先加载网页");
  if (id === "clean") return cleanDlg();
  if (id === "export")
    return dlg(
      "导出当前结果",
      "<p>" +
        esc($("count").textContent) +
        ' · 当前筛选后的全部页</p><div class="row wrap">' +
        [
          "xlsx",
          "csv",
          "json",
          "jsonl",
          "txt",
          "md",
          "html",
          "pdf",
          "sqlite",
          "xml",
          "zip",
        ]
          .map((f) => btn(f.toUpperCase(), 'exportData("' + f + '")'))
          .join("") +
        '</div><p class="tip">ZIP 包含 JSON。SQLite 将每行保存为 JSON 文本。CSV 中的公式前缀已转义。</p>',
    );
  if (id === "download") return downloadDlg();
}
function nextDefault() {
  $("c_next").value = "a[rel=next], .next a, a.next";
}
function saveFlow(reload = false) {
  conf(specs);
  config.all = $("all").checked;
  config.extra = val("extra");
  draftSave();
  closeDlg();
  if (reload) openPage();
  else msg("采集参数已保存");
}
async function run() {
  if (!group || jobView || loading) return msg("请先选择网页数据区域");
  if (page.url !== val("url").trim()) return msg("网址已改变，请先探索网页");
  if (!group.fields.some((f) => f.on)) return msg("请至少保留一列");
  if (
    (config.every || config.all) &&
    !confirm("将按所设范围或计划持续采集，确认拥有访问权限并继续？")
  )
    return;
  let c = { ...config, group, clean, url: page.url, download: false };
  await api("run", { config: c });
  panel("jobs");
}
async function jobs() {
  let d = await api("jobs");
  if (!$("jobs") || !$("dialog").open) return;
  jobList = d.list;
  $("jobs").innerHTML =
    d.list
      .map(
        (
          {
            id,
            state,
            c,
            stamp,
            count,
            done,
            pending,
            errors,
            log,
            delta,
            prev,
          },
          i,
        ) => {
          let acts = ["运行", "等待"].includes(state)
            ? ["暂停", "停止"]
            : ["暂停", "停止", "达到上限"].includes(state)
              ? ["继续"]
              : [];
          if (errors.length && state !== "运行") acts.push("重试失败");
          if (d.timers[id]) acts.push("取消计划");
          return (
            '<div class="box"><div class="between"><b>' +
            esc(c.download ? "资源下载" : c.group.title) +
            '</b><span class="pill">' +
            state +
            "</span></div><small>" +
            stamp +
            " · " +
            esc(c.url.slice(0, 90)) +
            "</small><p>成功 " +
            done.length +
            "　剩余 " +
            pending.length +
            "　失败 " +
            errors.length +
            "　记录 " +
            count +
            (delta ? "　新增 " + delta[0] + " / 移除 " + delta[1] : "") +
            "</p>" +
            (d.timers[id] ? "<p>每 " + c.every + " 分钟重复</p>" : "") +
            '<div class="row wrap">' +
            acts.map((a) => btn(a, "control(" + i + ',"' + a + '")')).join("") +
            btn("查看数据", "historyData(" + i + ")", "main") +
            (prev
              ? btn("新增", "historyData(" + i + ',"add")') +
                btn("移除", "historyData(" + i + ',"remove")')
              : "") +
            (!c.download ? btn("重用配置", "projectConfig(" + i + ")") : "") +
            "</div><details><summary>日志与页面</summary><small>" +
            esc(
              [log, ...errors.map((e) => e[0] + " " + e[2]), ...done].join(
                "\n",
              ),
            ).replaceAll("\n", "<br>") +
            "</small></details></div>"
          );
        },
      )
      .join("") || "<p>尚无任务。请在工作台点击「开始采集」。</p>";
}
async function control(i, action) {
  await api("control", { id: jobList[i].id, action });
  jobs();
}
async function historyData(i, diff = "") {
  let { rows, config: c } = await api("result", { id: jobList[i].id, diff });
  closeDlg();
  reset();
  jobView = true;
  raw = rows;
  group = c.download
    ? {
        fields: ["地址", "本地路径", "字节数", "SHA256"].map((name) => ({
          name,
          on: true,
          type: "文本",
        })),
      }
    : c.group;
  if (!c.download)
    group.fields.push({ name: "来源页面", on: true, type: "链接" });
  clean = c.clean || [];
  edit();
  render();
  hint("当前结果来自任务历史 · " + c.url);
  document.querySelector(".bottom").scrollIntoView();
}
function cleanDlg() {
  dlg(
    "清洗工作流",
    '<div class="tip">从上到下依次运行。拖动步骤改变顺序，原始记录不变。正则表达式只填写模式。拼接列填列号（从 1 开始）和连接符；拆分填分隔符和位置（从 0 开始）。</div>' +
      clean
        .map(
          (r, i) =>
            '<div class="node between" draggable="true" ondragstart="drag=' +
            i +
            '" ondragover="event.preventDefault()" ondrop="move(' +
            i +
            ')"><span>⠿ ' +
            (i + 1) +
            "　" +
            esc(group.fields[r.i]?.name) +
            " · " +
            esc([r.act, r.a, r.b].join(" ")) +
            "</span>" +
            btn("移除", "removeRule(" + i + ")") +
            "</div>",
        )
        .join("") +
      '<div class="form mt"><select id="col">' +
      group.fields
        .map(
          (f, i) =>
            '<option value="' +
            i +
            '">' +
            (i + 1) +
            " · " +
            esc(f.name) +
            "</option>",
        )
        .join("") +
      '</select><select id="act">' +
      ops([
        "去重",
        "去空白",
        "包含",
        "排除",
        "等于",
        "大于",
        "小于",
        "跳过空值",
        "填充空值",
        "替换",
        "正则提取",
        "转数字",
        "乘系数",
        "日期",
        "拼接列",
        "拆分",
      ]) +
      "</select>" +
      input("a", "匹配值 / 参数") +
      input("b", "替换值 / 单位 / 参数") +
      '</div><p class="row">' +
      btn("添加步骤", "addRule()", "main") +
      btn("完成", "closeDlg()") +
      "</p>",
  );
}
let drag = 0;
function refreshRules() {
  render();
  cleanDlg();
  draftSave();
}
function move(i) {
  snapshot();
  clean.splice(i, 0, clean.splice(drag, 1)[0]);
  refreshRules();
}
function removeRule(i) {
  snapshot();
  clean.splice(i, 1);
  refreshRules();
}
function addRule() {
  let rule = { i: val("col"), a: val("a"), b: val("b"), act: val("act") };
  if (rule.act === "正则提取")
    try {
      new RegExp(rule.a);
    } catch {
      return msg("正则语法错误");
    }
  snapshot();
  clean.push(rule);
  refreshRules();
}
async function exportData(format) {
  if (!result.length) return msg("没有可导出的结果");
  if (jobView && format === "py") return msg("请先选择网页提取规则");
  let path = await api("export", {
    format,
    heads,
    rows: format === "py" ? [] : result.map((x) => x.v),
    url: page.url,
    group,
  });
  lastExport = path;
  dlg(
    "保存成功",
    "<p>" +
      esc(path) +
      "</p>" +
      (format === "py"
        ? btn("打开代码编辑器", 'api("editor",{path:lastExport})') + " "
        : "") +
      btn("打开数据目录", 'api("folder")', "main"),
  );
}
let resources = [];
function downloadDlg(single) {
  resources = single
    ? [single]
    : Array.from(
        new Set(
          result.flatMap((r) => r.v.filter((x) => /^https?:\/\/\S+$/i.test(x))),
        ),
      );
  dlg(
    "下载当前结果中的资源",
    '<div class="tip">识别到 ' +
      resources.length +
      " 个唯一网址。选择要下载的文件，按格式分类并按哈希去重。仅下载有权保存的内容。尺寸过滤仅适用于常见位图。</div><p>" +
      btn(
        "选择全部",
        'document.querySelectorAll(".res").forEach(x=>x.checked=true)',
      ) +
      '</p><div class="overflow" style="max-height:200px">' +
      resources
        .slice(0, 500)
        .map(
          (u, i) =>
            '<div><label><input type="checkbox" ' +
            (single ? "checked" : "") +
            ' class="res" value="' +
            i +
            '">' +
            esc(u) +
            "</label></div>",
        )
        .join("") +
      '</div><div class="form mt">' +
      input("ext", "扩展名（如 jpg,png）") +
      input("mb", "单文件上限 MB", 20, "number") +
      input("width", "最小宽度", 0, "number") +
      input("height", "最小高度", 0, "number") +
      "</div><p>" +
      btn("启动下载", "doDownload()", "main") +
      "</p>",
  );
}
async function doDownload() {
  let a = [...document.querySelectorAll(".res:checked")].map(
    (x) => resources[x.value],
  );
  if (!a.length) return msg("请选择网址");
  await api("run", {
    config: {
      ...config,
      download: true,
      every: 0,
      limit: a.length,
      mb: +val("mb"),
      ext: val("ext"),
      width: +val("width"),
      height: +val("height"),
      url: a.shift(),
      extra: a.join("\n"),
      clean: [],
    },
  });
  panel("jobs");
}
async function saveAI() {
  msg(
    await api("config", {
      base: val("base"),
      key: val("key"),
      model: val("model"),
      budget: val("budget"),
    }),
  );
  $("key").value = "";
}
function assist() {
  dlg(
    "✧ 智能助手 · 本地优先",
    '<div id="reply" class="tip">当前有 ' +
      raw.length +
      ' 条原始记录。试试「只保留第一列」「按收藏升序」「只要学号」「识别字段」。</div><div class="row wrap mt">' +
      ["识别字段", "只保留第一列", "全部保留", "导出 Excel"]
        .map((s) => btn(s, 'localCmd("' + s + '")'))
        .join("") +
      '</div><textarea id="prompt" class="mt" placeholder="输入要求，先在本地处理"></textarea><div class="row mt">' +
      btn("本地处理", 'localCmd(val("prompt"))', "main") +
      btn("预览 AI 请求", "askPreview()") +
      "</div><p><small>只有确认发送后才会使用在线模型。模型只提供文字建议。</small></p>",
  );
}
function localCmd(s) {
  if (!group) return;
  let fs = group.fields,
    r = $("reply"),
    i = fs.findIndex((f) => s.includes(f.name));
  if (s.includes("识别")) {
    let guesses = fs.map((f) =>
      /字段/.test(f.name)
        ? /mAh$/.test(f.sample)
          ? "容量"
          : /℃$/.test(f.sample)
            ? "温度"
            : /V$/.test(f.sample)
              ? "电压"
              : f.name
        : f.name,
    );
    r.innerHTML =
      "本地建议　" +
      esc(guesses.join(" / ")) +
      "　" +
      btn("采用", "applyGuess(" + JSON.stringify(guesses) + ")");
    return;
  }
  if (s.includes("导出")) return panel("export");
  if (s.includes("全部保留")) toggleAll(true);
  else if (s.includes("第一列")) {
    fs.forEach((f, k) => (f.on = k === 0));
    edit();
    render();
  } else if (i >= 0 && /只要|只保留/.test(s)) {
    fs.forEach((f) => (f.on = s.includes(f.name)));
    edit();
    render();
  } else if (i >= 0 && /升序|降序/.test(s)) {
    sort = heads.indexOf(fs[i].name);
    desc = s.includes("降序");
    render();
  } else if (i >= 0 && s.match(/(低于|小于|大于|高于)\s*(\d+(\.\d+)?)/)) {
    let m = s.match(/(低于|小于|大于|高于)\s*(\d+(\.\d+)?)/);
    snapshot();
    clean.push({
      i,
      act: ["低于", "小于"].includes(m[1]) ? "小于" : "大于",
      a: m[2],
      b: "",
    });
    render();
  } else {
    r.textContent = "没有匹配到本地指令。可检查字段名，或预览 AI 请求。";
    return;
  }
  draftSave();
  r.textContent =
    "本地处理完成，当前 " + $("count").textContent + "，没有调用 API。";
}
function applyGuess(gs) {
  group.fields.forEach((f, i) => (f.name = gs[i]));
  edit();
  render();
  draftSave();
  closeDlg();
}
function askPreview() {
  let s = val("prompt") || "请根据字段类型给出提取建议。";
  dlg(
    "确认发送给配置的模型",
    '<p>以下仅附加字段名和类型，不含样本值。请自行移除敏感信息。最多发送 1000 字符。</p><textarea id="payload" maxlength="1000"></textarea><p>' +
      btn("确认发送", "sendAI()", "main") +
      '</p><div id="answer" class="tip"></div>',
  );
  $("payload").value = (
    s +
    "\n" +
    group.fields.map((f) => f.name + "/" + f.type).join(",")
  ).slice(0, 1000);
}
async function sendAI() {
  $("answer").textContent = "请求中…";
  let a = await api("ask", { message: val("payload") });
  if ($("answer")) $("answer").textContent = a;
}
setInterval(() => {
  if ($("dialog").open && $("jobs")) jobs();
}, 3500);
setInterval(() => api("ping"), 25000);
let lastExport = "";
modes(1);
boot();

async function boot() {
  setTool("browse");
  let s = await api("state");
  draft = s.draft;
  await openPage();
  if (draft) {
    clearTimeout(draftSave.t);
    $("hint").innerHTML =
      btn("恢复上次草稿", "openSaved(-1)") + "　仅手动恢复后访问上次网址。";
  }
}
function workflow() {
  if (!group) return;
  dlg(
    "工作流 · " + esc(group.title),
    '<div class="tip">网页采集顺序固定。可以拖动清洗步骤来调整处理次序。结果保存到数据中心，导出前可继续修改。</div>' +
      '<div class="node between"><b>01　输入网页</b>' +
      btn("配置批量输入", 'panel("flow")') +
      "</div><small>" +
      esc(page.url) +
      "</small>" +
      '<div class="node between"><b>02　加载与遍历</b>' +
      btn("配置翻页", 'panel("flow")') +
      "</div><small>最多 " +
      config.limit +
      " 页 · 等待 " +
      config.delay +
      " ms · 滚动 " +
      config.scroll +
      " 次</small>" +
      '<div class="node between"><b>03　逐条提取</b>' +
      btn("修改字段", "closeDlg();modes(1)") +
      "</div><small>" +
      esc(heads.join(" / ")) +
      "</small>" +
      '<div class="node between"><b>04　清洗与判断</b>' +
      btn("编辑步骤", "cleanDlg()") +
      "</div><small>" +
      esc(clean.map((x) => x.act).join(" → ") || "保留全部") +
      "</small>" +
      '<div class="node between"><b>05　保存结果</b>' +
      btn("查看历史", 'panel("data")') +
      '</div><div class="row mt">' +
      btn("保存项目", "saveProject()") +
      btn("开始采集", "run()", "main") +
      "</div>",
  );
}
function resourceMap() {
  if (!page) return;
  dlg(
    "页面资源地图",
    '<div class="tip">当前快照中发现的结构。点击查看内容，每组最多展示 100 条。跨页访问清单可在任务日志中查看。</div>' +
      page.groups
        .map(
          (g, i) =>
            '<details class="box" ontoggle="if(this.open)expandGroup(' +
            i +
            ')"><summary>' +
            esc(g.title) +
            " · " +
            (g.count ?? "") +
            "</summary><p>" +
            btn("切换到此组", "closeDlg();select(" + i + ")") +
            '</p><div class="overflow" id="map' +
            i +
            '"></div></details>',
        )
        .join(""),
  );
}
async function expandGroup(i) {
  let rr = await api("test", { group: page.groups[i] });
  if ($("map" + i))
    $("map" + i).innerHTML = rr
      .slice(0, 100)
      .map((r) => "<p>" + esc(r.join("　").slice(0, 320)) + "</p>")
      .join("");
}
function importDialog() {
  dlg(
    "本地数据 · 粘贴或读入文档",
    '<p class="tip">可粘贴由制表符分隔的 Excel 内容，或读取本地 XLSX、PDF 文字层、DOCX 段落。仅在本机处理。限 12 MB，表格前 50 列、5000 条，PDF 前 150 页。</p><textarea id="pasted" class="mt" placeholder="在这里粘贴表格…"></textarea><p><input id="doc" type="file" accept=".pdf,.docx,.xlsx"></p><p><label><input type="checkbox" checked id="usehead"> 表格首行为列名</label></p>' +
      btn("载入数据中心", "importData()", "main"),
  );
}
async function importData() {
  let f = $("doc").files[0],
    h = [],
    rr = [];
  if (f) {
    if (f.size > 12582912) return msg("请先拆分文件");
    let ext = f.name.split(".").pop().toLowerCase(),
      body = await new Promise((res, rej) => {
        let r = new FileReader();
        r.onload = () => res(r.result.split(",")[1]);
        r.onerror = rej;
        r.readAsDataURL(f);
      });
    rr = await api("doc", { body, ext });
    if (ext !== "xlsx") h = ["序号", "文字"];
  } else
    rr = val("pasted")
      .split(/\r?\n/)
      .filter((x) => x.trim())
      .slice(0, 5001)
      .map((x) => x.split("\t").slice(0, 50));
  if (!h.length && $("usehead").checked) h = rr.shift() || [];
  if (!rr.length) return msg("未发现记录");
  let width = Math.max(h.length, ...rr.map((r) => r.length));
  while (width > 1 && !h[width - 1] && !rr.some((r) => r[width - 1])) width--;
  reset();
  jobView = true;
  raw = rr
    .slice(0, 5000)
    .map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  group = {
    title: "本地导入",
    fields: raw[0].map((sample, i) => ({
      name: h[i] || "字段" + (i + 1),
      type:
        /学号|编号|型号/.test(h[i]) || /^0\d/.test(sample)
          ? "标识符"
          : /^\d+(\.\d+)?$/.test(sample)
            ? "数值"
            : "文本",
      sample,
      on: true,
    })),
  };
  closeDlg();
  edit();
  render();
  hint("已载入本地文档，导出后再离开。网页快照保持不变。");
  document.querySelector(".bottom").scrollIntoView();
}
