/* ============================================================
 * 万物写作工坊 · 网页端适配层 (adapter.js)
 * ------------------------------------------------------------
 * 作用：让桌面端完整前端 (index.html) 在浏览器 + 会员站后端上直接跑。
 * 原则：只做「浏览器化」适配，不改任何业务 JS。
 *   1) 登录态：引入会员站 cloud-sdk，把 accessToken 注入 x-user-token
 *   2) 门禁：网页端不做本机激活，模拟已授权，跳过首启引导遮罩
 *   3) 菜单裁剪：隐藏本机绑定 / 漫画模块（胜元 2026-11-26 拍板）
 *   4) 端点兜底：后端未实现的端点返回友好空数据，避免首屏满屏报错
 *   5) 皮肤：默认酸绿浅色
 * 后续每补一个真端点，就从 STUB_SET 里删掉对应项即可。
 * ============================================================ */
(function () {
  "use strict";

  // ---------- 1) 登录态（复用会员站同 appId 的 SDK）----------
  // SDK / config.js 在 <head> 里同步引入；这里只读取，不重复加载。
  var _token = "";
  var AUTH_KEY = "buhuo_web_auth_v1";
  function authLoad() {
    try {
      var o = JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
      if (!o || !o.t) return null;
      if (o.e && o.e < Math.floor(Date.now() / 1000) + 60) return null;
      return o;
    } catch (e) { return null; }
  }
  function readToken() {
    // 自有域名下 SDK 会话（存 workbuddy.host 域）跨域拿不到，先读本站登录态
    var a = authLoad();
    if (a) return a.t;
    try {
      // config.js 用 `const cloud` 顶层声明（不挂 window），同全局词法作用域可见。
      // 用 typeof 规避未加载时的 ReferenceError。
      var c = (typeof cloud !== "undefined") ? cloud : window.cloud;
      if (!c || !c.auth || !c.auth.getSession) return "";
      var s = c.auth.getSession();
      var sess = s && (s.data && s.data.session || s.session);
      return (sess && sess.access_token) || "";
    } catch (e) { return ""; }
  }
  window.__wbToken = function () { if (!_token) _token = readToken(); return _token; };
  /* 网页端标记：index.html 里个别文案要按端区分（例：抓取结果在网页端只存本机浏览器，
     桌面端才是永久入库）。桌面端不加载本文件，拿不到这个标记，文案不会变。 */
  window.__FU_WEB = true;

  // ---------- 2) 门禁绕过 ----------
  // 桌面端 frgBoot() 在脚本底部同步调用，必须在它之前把 localStorage 标记设好。
  try { localStorage.setItem("buhuo_onboarded_v1", "1"); } catch (e) {}

  // ---------- 3) 端点兜底 ----------
  // 值 = 该端点被拦时返回的 JSON。空对象/数组按各前端函数容错设计。
  var STUB = {
    "/api/activation/status": {
      is_activated: true, tier: "web", tier_label: "网页版",
      machine_code: "WEB", days_left: 999, expire_at: "", hours_left: 0
    },
    "/api/auth/access": {
      allowed: true, need_login: false,
      cloud: { logged_in: true, username: "网页版用户" },
      license: { is_activated: true, tier: "web" },
      reason: "", message: ""
    },
    /* 🔴 2026-12-02：/api/cloud/status 与 /api/image/billing 已从这张静态表移出 ——
       它们必须真查云端余额（见 cloudStatus()）。静态兜底里写死 logged_in/balance
       会让「已登录却显示 —/0 分」永远无法自愈，别再写回去。 */
    "/api/ip-profile": { ok: true, profile: null },
    "/api/cache/stats": { ok: true, tokens: 0, calls: 0, size: 0 },
    "/api/cockpit/data": { ok: true, accounts: [], summary: {}, rows: [] },
    "/api/style-profile": { ok: true, profiles: [], active: null },
    "/api/ext-cookie/status": { ok: false, configured: false },
    "/api/accounts": { ok: true, accounts: [] },
    "/api/reminders": { ok: true, items: [] },
    "/api/user": { ok: true, username: "网页版用户" },
    /* 网页端 Token 用量：真实统计在会员站侧还没接，给一份结构完整的空账。
       🔴 必须是 success:true + today/week/by_model 全套：前端只判 d.success，
          少一个字段就渲染成「⚠ 读取失败」，看着像坏了。 */
    "/api/token-stats": {
      success: true,
      today: { tokens: 0, calls: 0 },
      week: { tokens: 0, calls: 0 },
      by_model: []
    },
    "/api/models/vision": { ok: true, models: [] },
    "/api/themes14": { ok: true, themes: [] },
    "/api/styles": { ok: true, styles: [] },
    "/api/tutorial": { ok: true, steps: [] },
    // 下面是实测会在首屏打 404 的（桌面端本地接口，云端没有）：
    // 不兜会刷一屏红字，而且「加载模型/风格失败」会弹给用户看
    "/api/models": { ok: true, models: [], styles: [] },
    "/api/style-layers": { ok: true, items: [], layers: [] },
    "/api/books": { ok: true, items: [], books: [] },
    // 生图模型/风格：网页端只走 KG 云端的 gpt-image-2.6-sunburst，本地模型列表没有意义。
    // 不给会连打两个 404，并在「配图」「漫画」面板各挂一条红色失败说明。
    "/api/image/models": { ok: true, models: [{ id: "gpt-image-2.6-sunburst", name: "GPT-Image-2.6-Sunburst（云端）" }] },
    "/api/image/styles": {
      ok: true,
      styles: [
        { id: "k3_minimal", name: "K3简约风格" },
        { id: "hand_drawn", name: "手绘风格" },
        { id: "flat_cover", name: "扁平风格" },
        { id: "photo_real", name: "写实质感" }
      ]
    }
  };
  // 前缀匹配（这些端点的子路径也兜底）
  var STUB_PREFIX = [
    "/api/inspiration/", "/api/redfox/", "/api/feed/refresh",
    "/api/wx/scan/", "/api/update/", "/api/local-", "/api/diag/",
    "/api/metrics/", "/api/library/", "/api/materials/", "/api/presets/"
  ];
  // 真正由后端实现的端点（放行，绝不拦）
  var REAL = [
    "/api/health", "/api/ai-score", "/api/detox", "/api/aihot",
    "/api/typeset/slots", "/api/typeset/componentize", "/api/export/html",
    "/api/docx-text", "/api/preflight",
    "/api/works/save", "/api/works/list", "/api/works/load", "/api/works/delete",
    "/api/generate", "/api/outline", "/api/write", "/api/polish",
    "/api/improve-title", "/api/improve-content", "/api/generate-titles",
    "/api/rewrite-segment", "/api/hotspot/sync/", "/api/byok/",
    "/api/img", "/api/feed/img", "/api/image/generate",
    /* 图生图（二创复刻）：同样走浏览器直连 KG API，不经过本机后端 */
    "/api/image/ref-regen", "/api/image/edit"
  ];

  /* ── 万家能力清单 / 数据源注册表（2026-12-01）────────────────────────────
     🔴 故障：网页端这两个端点原来落在 STUB_PREFIX（/api/redfox/、/api/inspiration/）
        兜底成 {items:[],list:[],rows:[],data:[]} —— **没有 caps / sources 字段**，
        于是「一键标题 · 万物抓取」显示「数据源加载失败」，
        「灵感库 · 万物抓取」永远停在「正在读取万物能力…」。
     修法：把桌面端 registry / redfox_caps 的真实清单静态内嵌（都是纯元数据、零网络），
        前端按真实清单渲染；真正「抓取」动作仍明确告知网页端不做（见 WEB_FETCH_MSG）。
     维护：桌面端改了能力/数据源，跑 tools/dump_web_caps.py 重新生成这两段常量。 */
  var WEB_CAPS = [{"key":"pick_gzh","need":"找选题","platform":"公众号","name":"公众号爆款文章","has_keyword":true,"needs_content":false,"cost":"¥0.03/次","note":"万物 10w+ 爆文榜（真·爆款，每条自带全文+首图，二创可直接用）","points":5,"local":false,"tier_label":"单次抓取（引流价）","builtin_keywords":["AI工具","AI副业","ChatGPT","AI绘画","提示词","AI智能体","大模型","效率神器"]},{"key":"pick_gzh_search","need":"找选题","platform":"公众号","name":"公众号关键词搜索（精准但非爆款）","has_keyword":true,"needs_content":false,"cost":"¥0.06/次","note":"按关键词搜索该词下的公众号文章（阅读天花板低，通常不是爆款）","points":5,"local":false,"tier_label":"单次抓取（引流价）","builtin_keywords":["AI工具","AI副业","ChatGPT","AI绘画","提示词","AI智能体","大模型","效率神器"]},{"key":"pick_xhs","need":"找选题","platform":"小红书","name":"小红书爆款笔记","has_keyword":true,"needs_content":false,"cost":"¥0.06/次","note":"按互动取小红书热门笔记","points":5,"local":false,"tier_label":"单次抓取（引流价）","builtin_keywords":["AI工具","AI副业","ChatGPT","AI绘画","提示词","AI智能体","大模型","效率神器"]},{"key":"pick_dy","need":"找选题","platform":"抖音","name":"抖音爆款作品","has_keyword":true,"needs_content":false,"cost":"¥0.06/次","note":"优质库，接口可能标注「即将上线」，失败会提示","points":5,"local":false,"tier_label":"单次抓取（引流价）","builtin_keywords":["AI工具","AI副业","ChatGPT","AI绘画","提示词","AI智能体","大模型","效率神器"]},{"key":"account_dy","need":"找对标","platform":"抖音","name":"抖音对标账号","has_keyword":true,"needs_content":false,"cost":"¥0.06/次","note":"按关键词搜抖音博主，带粉丝数/作品数/总获赞；优质库可能即将上线","points":10,"local":false,"tier_label":"抓取 + 结构化解读","builtin_keywords":["AI博主","AI工具","副业","知识付费","自媒体运营"]},{"key":"hot_all","need":"追热点","platform":"全网","name":"全网热搜（7 平台）","has_keyword":false,"needs_content":false,"cost":"¥0.06/次","note":"抖音/微博/B站/快手/知乎/头条/百度，默认近 24 小时","points":5,"local":false,"tier_label":"单次抓取（引流价）","builtin_keywords":[]},{"key":"lowfan_xhs","need":"查爆款","platform":"小红书","name":"小红书低粉爆款","has_keyword":true,"needs_content":false,"cost":"¥0.06/次","note":"粉丝<5000 且 赞藏>1万 的高互动笔记（本地筛选）","points":5,"local":false,"tier_label":"单次抓取（引流价）","builtin_keywords":["AI工具","AI副业","ChatGPT","AI绘画","效率神器"]},{"key":"high_gzh","need":"查爆款","platform":"公众号","name":"公众号高阅读爆款","has_keyword":true,"needs_content":false,"cost":"¥0.06/次","note":"阅读≥5万 的文章（本地筛选）","points":5,"local":false,"tier_label":"单次抓取（引流价）","builtin_keywords":["AI工具","AI副业","ChatGPT","AI绘画","效率神器"]},{"key":"wordcheck","need":"合规检测","platform":"多平台","name":"违禁词检测","has_keyword":false,"needs_content":true,"cost":"免费（本机词库）","note":"本机合规词库（广告法/健康功效/账号红线），秒出、不联网、不扣分","points":0,"local":true,"tier_label":"","builtin_keywords":[]}];
  var WEB_NEEDS = ["找选题","找对标","追热点","查爆款","合规检测"];
  var WEB_SOURCES = [{"key":"aihot","name":"AI HOT","type":"api","domains":["科技AI"],"requires":"none","enabled":true,"risk":"低","desc":"零 Key 真实 AI 资讯底座（仅 科技AI 赛道注入）","mode":"existing","mode_label":"原有调用","billing":"免费（软件直连公开接口/公开检索，不额外扣费）"},{"key":"github","name":"GitHub 热门","type":"api","domains":["科技AI","财经副业","人文历史","职场成长"],"requires":"none","enabled":true,"risk":"低","desc":"零 Key；近 7 天新建+高星开源项目（科技AI/开源/效率工具向专属源）","mode":"existing","mode_label":"原有调用","billing":"免费（软件直连公开接口/公开检索，不额外扣费）"},{"key":"monitor","name":"开源热点","type":"selfhost","domains":["科技AI"],"requires":"selfhost","enabled":true,"risk":"低","desc":"自托管开源热点监控（设置→数据源填地址；仅 科技AI 赛道）","mode":"local","mode_label":"本地","billing":"免费（跑你本机/自托管服务，占用本机算力）"},{"key":"cocoloop","name":"社区信号","type":"api","domains":["*"],"requires":"none","enabled":true,"risk":"低","desc":"零 Key；Discourse /latest.json，关键词白名单+72h时效过滤（AI/开源/副业向）","mode":"existing","mode_label":"原有调用","billing":"免费（软件直连公开接口/公开检索，不额外扣费）"},{"key":"news","name":"新闻","type":"search","domains":["*"],"requires":"none","enabled":true,"risk":"中","desc":"DuckDuckGo/Bing 公开检索（domain + 关键词 + 新闻）","mode":"existing","mode_label":"原有调用","billing":"免费（软件直连公开接口/公开检索，不额外扣费）"},{"key":"social","name":"社交媒体","type":"search","domains":["*"],"requires":"none","enabled":true,"risk":"中","desc":"open_web_fetch 真实公开讨论（偏向用户视角）","mode":"existing","mode_label":"原有调用","billing":"免费（软件直连公开接口/公开检索，不额外扣费）"},{"key":"bilibili","name":"B站热门","type":"api","domains":["影视短剧","游戏动漫"],"requires":"none","enabled":true,"risk":"低","desc":"B站官方 popular API（零 Key，影视短剧/游戏动漫主源，细分白名单上浮）","mode":"existing","mode_label":"原有调用","billing":"免费（软件直连公开接口/公开检索，不额外扣费）"},{"key":"news_rss","name":"门户新闻RSS","type":"rss","domains":["科技AI","财经副业","职场成长","健康养生","教育亲子"],"requires":"none","enabled":true,"risk":"中","desc":"36氪/少数派/虎嗅 RSS（零 Key；源失效会优雅降级）","mode":"existing","mode_label":"原有调用","billing":"免费（软件直连公开接口/公开检索，不额外扣费）"},{"key":"lowfan","name":"低粉爆赞","type":"builtin","domains":["*"],"requires":"none","enabled":false,"risk":"低","desc":"已并入驾驶舱热点流；平台原生爆赞需 BYOK Cookie，默认不启用","mode":"local","mode_label":"本地","billing":"免费（跑你本机/自托管服务，占用本机算力）"},{"key":"redfox","name":"万物抓取","type":"api","domains":["*"],"requires":"key","enabled":true,"risk":"中","desc":"多平台爆款/竞品情报（登录云端账号后用积分抓，万物成本由开发者承担；仅作选题参考，勿搬运原文）","mode":"redfox","mode_label":"万物抓取","billing":"按次扣软件积分（单次 5 分，调用成本由开发者承担）"}];
  var WEB_FETCH_MSG = "这个入口在网页端不可用（抓取要按次扣积分，请在「热点广场」里操作）。"
    + "客户端抓一轮后会自动同步到这里的「热点广场」，网页端可以直接浏览、二创。"
    + "本地合规检测请用左侧「内容质检」模块。";

  /* ══════════════════════════════════════════════════════════════════════
     网页端站内抓取 · __WEB_FEED_FETCH_1201__
     需求（2026-12-01 胜元）：「网页端需要站内抓取（用户指定赛道抓取的重要功能）」。

     链路：前端 refresh-async/refresh-status（页面原样不动）
        → 本模块拼 action+params → 同源 POST /api/redfox（会员站代理，
          服务端验 token + 扣积分 + 失败退分）
        → 拿上游原始 data → 按桌面端 app/core/redfox_feed.py 同一套字段归一化
        → 写 localStorage（网页端没有本地库存）→ 并入 /api/feed/library。

     三条硬规矩：
       ① 没登录就说没登录，绝不用空列表冒充「榜单还没出」；
       ② 空榜 / 上游失败如实回传，不伪造条目；
       ③ localStorage 只在本机本浏览器有效，换设备会丢 —— 提示里要说清。
     ══════════════════════════════════════════════════════════════════════ */
  var _wfNativeFetch = window.fetch.bind(window);
  /* 与桌面端 index.html 的 FEED_TRACKS 同一份（21 个上游真实赛道） */
  var WEB_FEED_TRACKS = ["人文资讯", "知识百科", "健康养生", "时尚潮流", "乐活生活",
    "旅游出行", "搞笑幽默", "情感心理", "体育娱乐", "美容美体", "文摘精选", "财富理财",
    "科技数码", "科技AI", "创投商业", "汽车交通", "房产楼市", "职场发展", "教育考试",
    "学术研究", "企业品牌"];
  var WEB_FEED_LABEL = { all: "全量", track: "指定赛道", keyword: "关键词",
                         original: "原创爆款", ai: "AI垂类" };
  var WEB_FEED_KEY = "wb_feed_extra_v1";
  var _WEB_FEED_JOB = null;

  function wfPad(n) { return (n < 10 ? "0" : "") + n; }
  /* 万物榜单 T+1：18:30 后昨日数据才发布，之前退到前天，避免抓空（同 _yesterday） */
  function wfDay() {
    var now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
    var back = (mins >= 18 * 60 + 30) ? 1 : 2;
    var d = new Date(now.getTime() - back * 86400000);
    return d.getFullYear() + "-" + wfPad(d.getMonth() + 1) + "-" + wfPad(d.getDate());
  }
  /* 替代 Python 的 md5(oriUrl)[:12]；只当去重/详情定位的 id 用，不需要密码学强度 */
  function wfHash(s) {
    var h = 2166136261 >>> 0, t = String(s || "");
    for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return ("00000000" + h.toString(16)).slice(-8);
  }
  function wfItemId(u) { return wfHash(u).slice(0, 12); }
  /* 抄 app/core/redfox_feed.py::_clean_text：贴图条目的 summary 常是模板 HTML 属性，
     不清就是满屏 &quot; / data-xxx=。清完剩不下像样中文就返回空（宁缺毋滥）。 */
  function wfCleanText(s) {
    if (!s) return "";
    var t = String(s);
    t = t.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<")
         .replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
    t = t.replace(/\\x[0-9a-fA-F]{2}|\\u[0-9a-fA-F]{4}|\\n|\\r|\\t/g, " ");
    t = t.replace(/<[^>]+>/g, " ");
    t = t.replace(/\bdata-[a-zA-Z-]+\s*=\s*("[^"]*"|'[^']*'|\S+)/g, " ");
    t = t.replace(/\bstyle\s*=\s*("[^"]*"|'[^']*'|\S+)/g, " ");
    t = t.replace(/\b[a-zA-Z-]+\s*:\s*#[0-9a-fA-F]{3,8}\b/g, " ");
    t = t.replace(/#[0-9a-fA-F]{6,8}\b/g, " ");
    t = t.replace(/["';=]+/g, " ").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    var n = (t.match(/[\u4e00-\u9fa5A-Za-z0-9]/g) || []).length;
    return n < 5 ? "" : t;
  }
  function wfField(o, k, d) {
    var v = o ? o[k] : undefined;
    if (v === undefined || v === null) return (d === undefined ? "" : d);
    return v;
  }
  function wfHttp(u) { return typeof u === "string" && /^https?:\/\//i.test(u); }

  /* 与 feed_seed.json / 桌面端 _ITEM_FIELDS 对齐；多写两个：mode(来源)、dataDate(日期) */
  var WF_FIELDS = ["oriUrl", "title", "summary", "coverUrl", "thumbnail", "clicksCount",
    "shareCount", "likeCount", "userName", "publicTime", "orderNum", "photoId",
    "originalFlag", "fans", "content", "track", "commentCount", "watchCount"];

  function wfNormRank(raw, mode, day) {
    var it = {}, i, k;
    for (i = 0; i < WF_FIELDS.length; i++) { k = WF_FIELDS[i]; it[k] = wfField(raw, k); }
    it.summary = wfCleanText(it.summary);
    it.id = wfItemId(String(it.oriUrl));
    it.mode = WEB_FEED_LABEL[mode] || mode;
    it.dataDate = day || "";
    it.source = "本机抓取";
    if (typeof it.content === "string" && it.content.length > 3000) {
      it.content = it.content.slice(0, 3000);   // localStorage 容量有限，二创前 3000 字够用
    }
    return it;
  }
  function wfNormKeyword(raw, mode, day) {
    var it = wfNormRank(raw, mode, day);
    it.oriUrl = wfField(raw, "workUrl") || wfField(raw, "sourceUrl") || "";
    it.userName = wfField(raw, "author", it.userName);
    it.clicksCount = wfField(raw, "readCount", it.clicksCount);
    it.publicTime = wfField(raw, "publishTime", it.publicTime);
    it.coverUrl = "";                            // 实测关键词结果 0/20 全无封面
    it.id = wfItemId(String(it.oriUrl));
    return it;
  }
  function wfNormAi(raw, mode, day) {
    var it = wfNormRank(raw, mode, day);
    it.oriUrl = wfField(raw, "url") || "";
    it.publicTime = wfField(raw, "gmtCreate", it.publicTime);
    it.summary = wfCleanText(it.summary || wfField(raw, "memo") || wfField(raw, "topic"));
    it.shareCount = wfField(raw, "shareCount", it.shareCount);
    it.likeCount = wfField(raw, "likeCount", it.likeCount);
    it.commentCount = wfField(raw, "commentCount", it.commentCount);
    it.id = wfItemId(String(it.oriUrl));
    return it;
  }

  /* 同源 /api/redfox：会员站通用代理（白名单 action、服务端扣分、失败退分） */
  function wfRedfox(action, params) {
    var tok = window.__wbToken();
    if (!tok) {
      return Promise.resolve({ ok: false, error: "need_login",
        message: "请先登录会员账号（右上角登录），登录后按次扣积分抓取" });
    }
    return _wfNativeFetch("/api/redfox", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-token": tok },
      body: JSON.stringify({ action: action, params: params || {}, tier: "member" })
    }).then(function (r) { return r.json(); })
      .catch(function (e) {
        return { ok: false, error: "network",
                 message: "代理连不上（" + ((e && e.name) || "Error") + "）" };
      });
  }

  /* 对应桌面端 redfox_feed.rank()：同样的 mode → action/params 映射 */
  /* 单次抓取一个日期。抽出来是为了「空榜自动回退到更早日期」——上游对空结果
     不收费（返回 3203「积分未扣除」），服务端也会退分，所以多试两天零成本。 */
  function wfRankOnce(mode, kw, tr, day, stage) {
    var action, params, norm;
    if (mode === "ai") {
      action = "gzh_search_ai";
      params = { keyword: kw || "人工智能", pageNum: 1, pageSize: 30 };
      norm = wfNormAi;
    } else if (mode === "keyword") {
      action = "gzh_search_work";
      params = { keyword: kw, pageNum: 1, pageSize: 20 };
      norm = wfNormKeyword;
    } else if (mode === "original") {
      action = "gzh_rank_original";
      params = { type: "总排名", startDate: day, endDate: day };
      norm = wfNormRank;
    } else {
      action = "gzh_rank_10w";
      params = { type: (mode === "track" ? (tr || WEB_FEED_TRACKS[0]) : "总排名"),
                 startDate: day, endDate: day };
      norm = wfNormRank;
    }
    return wfRedfox(action, params).then(function (res) {
      if (!res || res.ok === false) {
        /* 🔴 2026-12-02：「上游这个日期没数据」不是故障 —— 旧逻辑一律回 success:false，
           前端弹「抓取失败」，用户以为是坏了。用 empty 标记交给外层决定是否回退日期。 */
        if (res && (res.empty || String(res.error || "") === "empty")) {
          return { empty: true, code: res.code, message: String(res.message || "") };
        }
        var blob = String((res && res.error) || "") + " " + String((res && res.message) || "");
        var needLogin = /NOT_SIGNED_IN|need_login|登录|凭证|积分不足|余额/.test(blob);
        return { fail: true, needLogin: needLogin,
                 error: (res && (res.message || res.error)) || "抓取失败" };
      }
      var data = res.data;
      var list = Array.isArray(data) ? data
               : ((data && Array.isArray(data.list)) ? data.list : []);
      stage(72, "已返回 " + list.length + " 条，正在整理…");
      var items = [], seen = {}, i, it;
      for (i = 0; i < list.length; i++) {
        if (!list[i] || typeof list[i] !== "object") continue;
        it = norm(list[i], mode, day);
        if (!wfHttp(it.oriUrl)) continue;
        if (seen[it.oriUrl]) continue;
        seen[it.oriUrl] = 1;
        items.push(it);
      }
      return { items: items };
    });
  }

  function wfRank(mode, keyword, track, dataDate, onStage) {
    var stage = onStage || function () {};
    var kw = String(keyword || "").replace(/^\s+|\s+$/g, "");
    var tr = String(track || "").replace(/^\s+|\s+$/g, "");
    var given = String(dataDate || "").replace(/^\s+|\s+$/g, "");
    if (mode === "keyword" && !kw) {
      return Promise.resolve({ success: false, error: "关键词不能为空" });
    }
    /* 候选日期：用户明确指定就只试那一天；否则依次试 今日规则日 → 前一日 → 前两日。
       榜单类（all/track/original）才有「某天没数据」的概念，关键词/AI 搜索不按日期走。 */
    var days = [given || wfDay()];
    if (!given && (mode === "all" || mode === "track" || mode === "original")) {
      for (var k = 1; k <= 2; k++) {
        var d = wfDayOffset(k);
        if (days.indexOf(d) < 0) days.push(d);
      }
    }
    var idx = 0, tried = [];
    function step() {
      var day = days[idx];
      tried.push(day);
      stage(18, "正在检索「" + (WEB_FEED_LABEL[mode] || mode) + "」" + day
        + (idx ? "（前面日期上游无数据，自动往更早找）" : "")
        + "（这一步最慢，约 15~25 秒）…");
      return wfRankOnce(mode, kw, tr, day, stage).then(function (r) {
        if (r && r.fail) {
          return { success: false, needLogin: r.needLogin, items: [], count: 0, error: r.error };
        }
        var items = (r && r.items) || [];
        if (items.length || mode === "keyword" || mode === "ai") {
          if (!items.length && mode === "keyword") {
            return { success: true, items: [], count: 0, empty: true, mode: mode, dataDate: day,
                     notice: "这个关键词下暂时没有条目，换个关键词再试。" };
          }
          return { success: true, items: items, count: items.length, mode: mode, dataDate: day,
                   notice: (mode === "keyword" ? "关键词结果通常没有封面图，会显示为文字卡片" : "") };
        }
        if (idx + 1 < days.length) { idx++; return step(); }
        /* 全部候选都空：说清试了哪几天，别让用户以为坏了 */
        return { success: true, items: [], count: 0, empty: true, mode: mode,
                 dataDate: day, tried: tried,
                 notice: "已自动试过 " + tried.join(" / ") + "，上游这几天都没有数据。"
                       + "库存里的旧内容保留；可换赛道或选更早日期。本次未产生上游费用，站内积分已退回。" };
      });
    }
    return step();
  }

  /* 往今天之前偏移 n 天（n=0 即 wfDay() 同一规则：18:30 前算两天前） */
  function wfDayOffset(n) {
    var now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
    var back = (mins >= 18 * 60 + 30 ? 1 : 2) + (n || 0);
    var d = new Date(now.getTime() - back * 86400000);
    return d.getFullYear() + "-" + wfPad(d.getMonth() + 1) + "-" + wfPad(d.getDate());
  }

  function wfLoad() {
    try {
      var s = localStorage.getItem(WEB_FEED_KEY);
      if (!s) return [];
      var j = JSON.parse(s);
      return (j && j.items && j.items.length) ? j.items : [];
    } catch (e) { return []; }
  }
  function wfSave(items) {
    /* 30 天滚动 + 最多 200 条，顺序与桌面端一致：新的在前 */
    var keep = [], lim = Date.now() - 30 * 86400000, i, it, t;
    for (i = 0; i < items.length && keep.length < 200; i++) {
      it = items[i];
      t = Date.parse(String(it.dataDate || "").replace(/-/g, "/"));
      if (isFinite(t) && t < lim) continue;
      keep.push(it);
    }
    try {
      localStorage.setItem(WEB_FEED_KEY, JSON.stringify({ at: Date.now(), items: keep }));
    } catch (e) {
      /* 容量满（QuotaExceeded）：先丢正文再存，绝不因为存不下就让抓取白跑 */
      var lite = [];
      for (i = 0; i < keep.length; i++) {
        var c = {};
        for (var k in keep[i]) { if (k === "content") continue; c[k] = keep[i][k]; }
        lite.push(c);
      }
      try { localStorage.setItem(WEB_FEED_KEY, JSON.stringify({ at: Date.now(), items: lite })); }
      catch (e2) { /* 真存不下就只留内存，本轮仍能看到 */ }
    }
  }
  function wfAdd(items) {
    var old = wfLoad(), seen = {}, out = [], i;
    for (i = 0; i < old.length; i++) {
      if (seen[old[i].oriUrl]) continue;
      seen[old[i].oriUrl] = 1; out.push(old[i]);
    }
    var added = 0;
    for (i = 0; i < (items || []).length; i++) {
      if (seen[items[i].oriUrl]) continue;
      seen[items[i].oriUrl] = 1; out.unshift(items[i]); added++;
    }
    wfSave(out);
    return { added: added, duplicate: Math.max(0, (items || []).length - added) };
  }
  /* ══════════════════════════════════════════════════════════════════════
     __WEB_FIX_1201D__ · 12-01 胜元二次拍板（推翻当日下午的共享决定）：
       用户自己抓的内容**只存这台设备的浏览器**；
       只有开发者/主理人同步到云端 hotspot_item 的库存，才由 pull 下发给所有登录用户。
     所以这里不再有 contribute 写云端，wfAdd()（localStorage）是唯一落点。
     顺带补赛道推断：云端 hotspot_item 上游不带 track，51 条里 50 条「未分类」
     看起来就是「没有分类」，按标题/摘要/正文前 300 字做本地归类（只填空不覆盖）。
     ══════════════════════════════════════════════════════════════════════ */
  var WF_TRACK_WORDS = [
    ["科技AI", ["人工智能", "大模型", "ChatGPT", "GPT", "AIGC", "算力", "深度学习", "AI工具", "AI"]],
    ["科技数码", ["手机", "芯片", "华为", "苹果", "数码", "电脑", "发布会", "iPhone", "鸿蒙"]],
    ["财富理财", ["基金", "股票", "理财", "投资", "A股", "比特币", "黄金", "利率", "存款", "保险"]],
    ["创投商业", ["创业", "融资", "商业模式", "营收", "上市", "老板", "生意", "公司", "裁员"]],
    ["房产楼市", ["房价", "楼市", "买房", "房地产", "房贷", "楼盘", "二手房"]],
    ["汽车交通", ["汽车", "新车", "车企", "电车", "驾照", "交通", "比亚迪", "新能源车"]],
    ["健康养生", ["健康", "养生", "疾病", "医生", "医院", "睡眠", "饮食", "癌症", "中医"]],
    ["教育考试", ["高考", "考研", "学校", "教育", "老师", "学生", "考试", "家长", "大学"]],
    ["学术研究", ["论文", "研究", "学术", "实验", "教授", "期刊", "课题"]],
    ["职场发展", ["职场", "打工", "面试", "工资", "领导", "同事", "副业", "跳槽", "简历"]],
    ["情感心理", ["情感", "婚姻", "离婚", "恋爱", "心理", "焦虑", "情绪", "亲密关系"]],
    ["体育娱乐", ["明星", "电影", "综艺", "球赛", "奥运", "演员", "娱乐", "演唱会"]],
    ["旅游出行", ["旅游", "旅行", "景区", "机票", "国庆", "出游", "自驾"]],
    ["时尚潮流", ["时尚", "穿搭", "服装", "潮流", "同款"]],
    ["美容美体", ["美容", "护肤", "化妆", "减肥", "整形", "抗衰"]],
    ["乐活生活", ["家居", "美食", "菜谱", "养花", "宠物", "收纳", "生活"]],
    ["搞笑幽默", ["搞笑", "段子", "笑话", "沙雕"]],
    ["知识百科", ["科普", "为什么", "冷知识", "历史", "百科"]],
    ["企业品牌", ["品牌", "企业", "官方", "公告"]],
    ["文摘精选", ["文摘", "散文", "读书", "书摘", "书单"]],
    ["人文资讯", ["社会", "新闻", "事件", "人物", "文化", "民生"]]
  ];
  function wfGuessTrack(r) {
    var t = String((r && r.title) || "") + " " + String((r && r.summary) || "")
          + " " + String((r && r.content) || "").slice(0, 300);
    for (var i = 0; i < WF_TRACK_WORDS.length; i++) {
      var ws = WF_TRACK_WORDS[i][1];
      for (var k = 0; k < ws.length; k++) {
        if (t.indexOf(ws[k]) >= 0) return WF_TRACK_WORDS[i][0];
      }
    }
    return "";
  }

  /* 云端库存 + 本机抓取结果合并：前端只认一个库，两边都喂进去 */
  function wfLibraryWithExtra(pulled) {
    var extra = wfLoad();
    if (!extra.length) return pulled || [];
    var seen = {}, out = [], i, it;
    for (i = 0; i < extra.length; i++) {
      it = extra[i];
      if (seen[it.oriUrl]) continue;
      seen[it.oriUrl] = 1; out.push(it);
    }
    for (i = 0; i < (pulled || []).length; i++) {
      it = pulled[i];
      if (!it || seen[it.oriUrl]) continue;
      seen[it.oriUrl] = 1; out.push(it);
    }
    return out;
  }

  function wfStartJob(mode, keyword, track, dataDate) {
    var now = Date.now();
    if (_WEB_FEED_JOB && _WEB_FEED_JOB.state === "running"
        && now - _WEB_FEED_JOB.started < 180000) {
      return { success: false, error: "已有一次抓取正在进行，请等它结束（约 20~30 秒）" };
    }
    var jid = "w" + now.toString(16);
    var job = { id: jid, state: "running", pct: 6, stage: "已提交，正在向万物请求…",
                count: 0, added: 0, duplicate: 0, error: "", notice: "", started: now };
    _WEB_FEED_JOB = job;
    wfRank(mode, keyword, track, dataDate, function (pct, st) {
      job.pct = pct; job.stage = st;
    }).then(function (r) {
      if (!r || !r.success) {
        job.state = "error"; job.pct = 100; job.stage = "抓取失败";
        job.error = (r && r.needLogin ? "需要先登录会员账号（右上角登录后重试）：" : "")
                  + String((r && r.error) || "抓取失败");
        return;
      }
      job.pct = 86; job.stage = "写入本机库存…";
      var m = wfAdd(r.items || []);
      job.count = (r.items || []).length;
      job.added = m.added; job.duplicate = m.duplicate;
      job.notice = String(r.notice || "");
      if (!r.empty && m.added === 0 && m.duplicate > 0) {
        job.notice += (job.notice ? "；" : "")
          + "这批条目浏览器里已经有了（榜单 T+1，明天 18:30 后再抓才有新的）";
      }
      function finish(msg) {
        /* 写完本机库存立刻让热点缓存失效：否则前端拿 60s 旧快照渲染，
           表现就是「抓取成功但列表没变，刷新才出来」。 */
        try { window.__wbInvalidateHotspots(); } catch (e) {}
        job.state = "done"; job.pct = 100; job.stage = "完成";
        if (msg) job.notice += (job.notice ? "；" : "") + msg;
      }
      if (r.empty || !r.items || !r.items.length) {
        finish(""); return;   // 空榜不写库，也不误报成功
      }
      /* __WEB_FIX_1201D__ 纯本地：不写云端，别的登录用户看不到这次抓取 */
      finish("结果只保存在这台设备的浏览器（换设备或清缓存会丢）；"
             + "主理人同步的库存才是所有登录用户可见");
      return;
    }).catch(function (e) {
      job.state = "error"; job.pct = 100; job.stage = "抓取失败";
      job.error = String((e && e.message) || e);
    });
    return { success: true, job_id: jid, async: true };
  }
  function wfJobStatus(jid) {
    var j = _WEB_FEED_JOB;
    if (!j || !jid || jid !== j.id) return { success: false, error: "任务不存在或已过期" };
    return { success: true, id: j.id, state: j.state, pct: j.pct, stage: j.stage,
             count: j.count, error: j.error, added: j.added, duplicate: j.duplicate,
             notice: j.notice, cloudOk: j.cloudOk, cloudAdded: j.cloudAdded,
             cloudUpdated: j.cloudUpdated, cloudDuplicate: j.cloudDuplicate,
             cloudError: j.cloudError };
  }

  /* 🔴 2026-12-02（胜元：已登录但不显示积分、点刷新也没用）：
     根因是 stubFor 把 /api/cloud/status 兜成了**同步假数据**
     `{logged_in:true, username, membership:{}}` —— 里面根本没有 balance 字段，
     前端 `bal = (typeof d.balance==='number') ? d.balance : null` 恒为 null，
     于是顶栏永远「—」、tooltip 恒显示「读取失败（网络或登录已过期）」。
     现在改成真查：带 x-user-token 打会员站 /api/cloud/credits（只读，不扣分）。 */
  function cloudCredits(tok) {
    return _fetch("/api/cloud/credits", {
      headers: { "x-user-token": tok }, cache: "no-store"
    }).then(function (r) { return r.json(); });
  }
  function authRaw() {
    try { return JSON.parse(localStorage.getItem(AUTH_KEY) || "null"); } catch (e) { return null; }
  }
  function cloudStatus() {
    var tok = window.__wbToken();
    var a = authLoad();
    if (!tok) {
      /* 🔴 2026-12-02：authLoad() 对「过期」和「没登录」都返回 null，
         界面于是把「刚登录过、token 2 小时到期」显示成「未登录」，
         用户会一直以为自己登着、只觉得积分不出来。这里区分开：
         有记录但已过期 → expired:true，前端显示「已过期，去重新登录」。 */
      var raw = authRaw();
      var expired = !!(raw && raw.t && raw.e && raw.e < Math.floor(Date.now() / 1000) + 60);
      return Promise.resolve({ logged_in: false, expired: expired, balance: null,
        username: (raw && raw.u) || "", membership: {} });
    }
    return cloudCredits(tok).then(function (d) {
      d = d || {};
      return {
        logged_in: !!d.logged_in,
        expired: !!d.expired,
        balance: (typeof d.balance === "number") ? d.balance : null,
        username: d.username || (a ? (a.u || "") : ""),
        membership: {}
      };
    }).catch(function () {
      /* 网络抖一下也别翻脸说「未登录」——保持登录态，余额留空让前端显示「—」 */
      return { logged_in: !!a, balance: null, username: a ? (a.u || "") : "",
               membership: {}, degraded: true };
    });
  }

  function stubFor(path) {
    /* 🔴 2026-11-27：这两个必须是「按真实登录态」动态返回，不能用静态 stub。
       写死 logged_in:true 会让前端永远以为已登录 —— 写作区顶部不提示登录、
       热点广场也不提示，用户只看到「初始化库存读取失败」这种误导文案。 */
    if (path === "/api/auth/access") {
      var a = authLoad();
      return {
        allowed: true, need_login: !a,
        cloud: { logged_in: !!a, username: a ? (a.u || "网页版用户") : "" },
        license: { is_activated: true, tier: "web" },
        reason: "", message: a ? "" : "登录后可同步云端热点库存"
      };
    }
    // 万物能力清单 / 数据源注册表：真实内嵌数据（不是空 stub）
    if (path === "/api/redfox/caps") {
      return { success: true, caps: WEB_CAPS, need_order: WEB_NEEDS };
    }
    if (path === "/api/inspiration/sources") {
      return { success: true, sources: WEB_SOURCES };
    }
    // 真正要抓的时候：说清「网页端不做」，不要给空数组（空数组会被当成「没结果」）
    if (path === "/api/redfox/run") {
      return { ok: false, msg: WEB_FETCH_MSG, items: [], count: 0 };
    }
    if (path === "/api/hot-topics") {
      return { success: false, parsed: [], data: "[]",
               meta: { sources: [ { name: "网页端", error: WEB_FETCH_MSG } ] } };
    }
    if (STUB[path]) return STUB[path];
    for (var i = 0; i < STUB_PREFIX.length; i++) {
      if (path.indexOf(STUB_PREFIX[i]) === 0) {
        return { ok: true, items: [], list: [], rows: [], data: [] };
      }
    }
    return null;
  }
  function isReal(url) {
    for (var i = 0; i < REAL.length; i++) {
      if (url.indexOf(REAL[i]) >= 0) return true;
    }
    return false;
  }
  function jsonResp(data) {
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }

  // ---------- 热点库存桥接（2026-11-26）----------
  // 桌面端首页/热点广场读 /api/feed/library（本机 DATA_DIR），会员站没这个路由。
  // 网页端改成读云端 hotspot_item：/api/hotspot/sync/pull（RLS authenticated），
  // 字段从 snake_case 转回桌面端 camelCase，前端渲染逻辑一行都不用改。
  // 这样「本地抓取 → 云端 → 网页端」才真正闭环。
  var _HOTSPOT_CACHE = { at: 0, items: null, auth: null };

  /* 🔴 2026-12-02（胜元：抓取成功但列表不更新，得刷新网页才出来）：
     pullHotspots 有 60s 缓存，抓完立刻读 /api/feed/library 会命中旧快照。
     抓取任务完成时强制失效，下一次读就是新的 —— 这是这条链路上唯一的缓存层。 */
  window.__wbInvalidateHotspots = function () {
    _HOTSPOT_CACHE = { at: 0, items: null, auth: null };
    return true;
  };

  function hpCount(n) {
    // 云端列是 int，桌面端显示的是 "10w+"，转回去才有原有观感
    n = Number(n);
    if (!isFinite(n) || n <= 0) return "";
    if (n >= 10000) {
      var w = n / 10000;
      return (Math.round(w * 10) / 10).toString().replace(/\.0$/, "") + "w+";
    }
    return String(Math.round(n));
  }

  /* 🔴 2026-12-01 共享后的分类兜底：
     云端 hotspot_item 没有 coverW/coverH 列，hotspot_publish 的 INSERT 又漏写
     form/track/data_date —— 别人看到共享条目时「首图规格硬判」拿不到尺寸。
     两道补救：① 服务端写入时按正文长度补 form（低置信），这里再兜一次；
     ② 前端后台量一次封面真实像素并按 oriUrl 缓存，之后 feedFormOf 就能用
        2.25~2.45 的规格硬判覆盖字数兜底，长文/贴图不会再互串。 */
  var WF_DIM_KEY = "wb_feed_dims_v2";
  var _WF_DIMS = {};
  try { _WF_DIMS = JSON.parse(localStorage.getItem(WF_DIM_KEY) || "{}") || {}; }
  catch (e) { _WF_DIMS = {}; }
  function wfDimSave() {
    try { localStorage.setItem(WF_DIM_KEY, JSON.stringify(_WF_DIMS)); } catch (e) {}
  }
  function wfFallbackForm(r) {
    var f = String((r && r.form) || "").trim();
    if (f === "article" || f === "sticker" || f === "comic") return f;
    var body = String((r && r.content) || "").replace(/\s/g, "");
    var n = body.length;
    return n >= 1000 ? "article" : (n <= 800 ? "sticker" : "unknown");
  }
  function wfProbeDims(rows) {
    var n = 0, i, r, u;
    for (i = 0; i < (rows || []).length && n < 60; i++) {
      r = rows[i] || {};
      u = String(r.ori_url || "");
      if (!u || !r.cover_url || _WF_DIMS[u]) continue;
      (function (url, cu) {
        var img = new Image();
        img.onload = function () {
          _WF_DIMS[url] = { w: img.naturalWidth || 0, h: img.naturalHeight || 0 };
          wfDimSave();
          _HOTSPOT_CACHE = { at: 0, items: null, auth: null };
        };
        img.onerror = function () {
          _WF_DIMS[url] = { w: 0, h: 0 };  // 记下来，避免每次刷新重试同一张坏图
          wfDimSave();
        };
        img.src = "/api/img?u=" + encodeURIComponent(cu);
      })(u, r.cover_url);
      n++;
    }
  }
  function hpRow(r) {
    var d = _WF_DIMS[r.ori_url] || {};
    return {
      id: r.item_id, oriUrl: r.ori_url, title: r.title, summary: r.summary,
      content: r.content, coverUrl: r.cover_url, thumbnail: r.thumbnail,
      track: r.track || wfGuessTrack(r), form: wfFallbackForm(r),
      formConfidence: r.form_confidence, formConflict: r.form_conflict,
      coverW: d.w || 0, coverH: d.h || 0,
      clicksCount: hpCount(r.clicks_count), shareCount: hpCount(r.share_count),
      likeCount: hpCount(r.like_count), commentCount: hpCount(r.comment_count),
      watchCount: hpCount(r.watch_count),
      userName: r.user_name, publicTime: r.public_time, dataDate: r.data_date,
      serverVersion: r.server_version,
      /* 2026-12-01 两渠道标记：公域 = 开发者用发卡工具同步的云端主库 + 随包公域历史基线；
         用户自抓（本机 localStorage）在 wfAdd 里另标「本机抓取」。respect 服务端标签。 */
      source: r.source || '公域同步'
    };
  }

  /* 公域匿名只读（__WEB_FIX_1201F__）：胜元 2026-12-01 23:17 拍板
     「公域对**所有登录用户 + 未登录访客**都可见」。
     未登录不再 return []，改拉 /api/hotspot/public（服务端本地公域镜像，
     零 token、零提权、零云端代读）；登录后仍走 authenticated pull，
     一旦 token 过期/被拒，自动降级到同一个匿名端点，绝不返回空白。 */
  function pullPublic() {
    return _fetch("/api/hotspot/public?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var rows = (j && j.items) || [];
        if (rows.length) wfProbeDims(rows);
        var out = [];
        for (var i = 0; i < rows.length; i++) out.push(hpRow(rows[i]));
        return out;
      })
      .catch(function () { return []; });
  }

  function pullHotspots(force) {
    var tok = window.__wbToken();
    var auth = tok ? 1 : 0;
    /* 缓存按登录态分区：登录/退出后必须重取，否则会拿另一态的结果
       （旧缓存只判 items + 60s，切账号时会串）。 */
    if (!force && _HOTSPOT_CACHE.items && _HOTSPOT_CACHE.auth === auth
        && Date.now() - _HOTSPOT_CACHE.at < 60000) {
      return Promise.resolve(_HOTSPOT_CACHE.items);
    }
    if (!auth) {
      return pullPublic().then(function (items) {
        _HOTSPOT_CACHE = { at: Date.now(), items: items, auth: 0 };
        return items;
      });
    }
    var out = [], since = 0, guard = 0;
    function next() {
      if (guard++ > 40) return Promise.resolve(out);
      var q = "/api/hotspot/sync/pull?since=" + since + "&limit=1000";
      return _fetch(q, { headers: { "x-user-token": tok }, cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var rows = (j && j.items) || [];
          wfProbeDims(rows);          // 后台补封面真实像素，供 feedFormOf 规格硬判
          for (var i = 0; i < rows.length; i++) out.push(hpRow(rows[i]));
          var sv = Number(j && j.server_version) || 0;
          if (!j || !j.has_more || !rows.length || sv <= since) return out;
          since = sv;
          return next();
        })
        .catch(function () { return out; });
    }
    return next().then(function (items) {
      /* 登录态但云端没给数据（token 过期 / RLS 拒绝 / 网络断）→ 降级公域匿名视图，
         保证「登录不该比不登录看得更少」。 */
      if (items && items.length) {
        _HOTSPOT_CACHE = { at: Date.now(), items: items, auth: 1 };
        return items;
      }
      return pullPublic().then(function (pub) {
        _HOTSPOT_CACHE = { at: Date.now(), items: pub, auth: 1 };
        return pub;
      });
    });
  }
  window.__wbHotspots = pullHotspots;
  window.__wbPublicHotspots = pullPublic;

  // ---------- 包装 fetch ----------
  var _fetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var path = url.split("?")[0];

    // 封面代理：桌面端是 /api/feed/img?u=xxx&w=400，会员站是 /api/img?u=xxx（同签名，直接改路径）
    // 不转的话封面全 404，瀑布流就是一排空图框。
    if (path === "/api/feed/img") {
      return _fetch(url.replace("/api/feed/img", "/api/img"), init);
    }

    // 站内抓取（2026-12-01）：异步任务 + 轮询，协议与桌面端一致
    if (path === "/api/feed/refresh-async") {
      var _fbd = {};
      try { _fbd = JSON.parse((init && init.body) || "{}"); } catch (e) {}
      return Promise.resolve(jsonResp(wfStartJob(_fbd.mode || "all",
        _fbd.keyword || "", _fbd.track || "", _fbd.data_date || "")));
    }
    if (path === "/api/feed/refresh-status") {
      var _jm = /[?&]job_id=([^&]+)/.exec(url);
      return Promise.resolve(jsonResp(wfJobStatus(_jm ? decodeURIComponent(_jm[1]) : "")));
    }

    // 热点库存 → 云端 hotspot_item + 本机抓取结果（网页端唯一数据源）
    if (path === "/api/feed/library") {
      return pullHotspots(false).then(function (items) {
        return jsonResp({ success: true, items: wfLibraryWithExtra(items) });
      });
    }

    // 生图端点 → 走会员站已验证的计费链路（浏览器直连 KG API）
    // 图生图（二创复刻）：带参考图，走 WBGen.generateRef（失败绝不降级文生图）
    if ((path === "/api/image/ref-regen" || path === "/api/image/edit") && window.WBGen) {
      var rb = {}; try { rb = JSON.parse((init && init.body) || "{}"); } catch (e) {}
      return window.WBGen.generateRef(rb).then(function (r) { return jsonResp(r); });
    }
    if (path === "/api/image/generate" && window.WBGen) {
      var body = {};
      try { body = JSON.parse((init && init.body) || "{}"); } catch (e) {}
      return window.WBGen.generate(body).then(function (r) { return jsonResp(r); });
    }

    // 模型预设：网页端自己实现（清单在 localStorage，Key 进云端保险箱）
    // 🔴 必须排在 STUB_PREFIX 的 /api/presets/ 之前，否则会被兜底成空清单
    if (path.indexOf("/api/presets/writing/") === 0) {
      var pact = path.slice("/api/presets/writing/".length);
      var pbd = {};
      try { pbd = JSON.parse((init && init.body) || "{}"); } catch (e) {}
      return presetsHandle(pact, pbd).then(function (o) { return jsonResp(o); });
    }

    // 云端积分：真查会员站（原来被 stubFor 兜成静态假数据 → 顶栏永远「—」）
    if (path === "/api/cloud/status") {
      return cloudStatus().then(function (o) { return jsonResp(o); });
    }
    // 出图面板的余额与顶栏同源，避免一边 0 分一边真实值
    if (path === "/api/image/billing") {
      return cloudStatus().then(function (s) {
        return jsonResp({
          ok: true, success: true, mode: "credits", cost_per_image: 3, cost: 3,
          balance: s.balance, login_expired: !!s.expired,
          logged_in: !!s.logged_in, quota_used: 0, quota_limit: 200
        });
      });
    }

    // 未实现端点 → 友好空数据（同步返回 Promise，不打扰后端）
    if (path.indexOf("/api/") === 0 && !isReal(url)) {
      var stub = stubFor(path);
      if (stub) return Promise.resolve(jsonResp(stub));
    }

    // 已实现端点 → 注入登录态
    init = init || {};
    var h = new Headers(init.headers || (input && input.headers) || {});
    var tok = window.__wbToken();
    if (tok && !h.has("x-user-token")) h.set("x-user-token", tok);
    init.headers = h;
    return _fetch(input, init);
  };

  // ---------- 4) 菜单裁剪 ----------
  // 本机绑定 + 漫画 + 热点写入按钮：胜元拍板侧栏不显示。
  var HIDE = {
    "comic-topic": 1, "comic-script": 1, "comic-image": 1,
    "comic-export": 1, "comic-ip": 1,
    "settings": 1  // 设置里全是本机激活/本地模型/自更新，网页端无意义
  };
  function trimMenu() {
    var nodes = document.querySelectorAll('[data-module]');
    for (var i = 0; i < nodes.length; i++) {
      var id = nodes[i].getAttribute("data-module");
      if (HIDE[id]) {
        nodes[i].style.display = "none";
      }
    }
    // 左下角设置入口（ws-set-btn）：打开的是本机激活/本地模型面板，网页端无意义
    // 注意 DOM 里有两份（桌面版 + 移动版），getElementById 只取第一个，必须 querySelectorAll
    var setBtns = document.querySelectorAll("#ws-set-btn");
    for (var s = 0; s < setBtns.length; s++) setBtns[s].style.display = "none";

    // 🔴 2026-12-01：原来这里把「抓取/刷新」按钮藏了（网页端只读）。
    //    胜元拍板网页端要站内抓取 → 按钮必须露出来，抓取走 wfStartJob。
    //    真不支持的（定时自动抓取）在 feed-auto 的 handler 里已单独拦。
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", trimMenu);
  } else { trimMenu(); }
  // 兜底：模块面板可能延迟渲染，再补一次
  setTimeout(trimMenu, 1500);

  // ---------- 4b) 动态插入的本机元素（MutationObserver 兜底）----------
  // 有些提示条是 JS 运行时创建的（如 #lm-guide「还没装本地去味模型」），
  // 一开始 DOM 里没有，靠 trimMenu 定时跑容易漏。这里持续监听。
  var DYN_HIDE_IDS = { "lm-guide": 1 };
  function killDyn(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.id && DYN_HIDE_IDS[node.id]) { node.style.display = "none"; return; }
    if (node.querySelectorAll) {
      var hit = node.querySelectorAll("#lm-guide");
      for (var i = 0; i < hit.length; i++) hit[i].style.display = "none";
    }
  }
  try {
    var mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) killDyn(added[j]);
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}

  // ---------- 5) 皮肤：默认酸绿浅色 ----------
  // B1 已在 index.html 里落了正式双皮肤令牌（body[data-skin="acid"] / "acid-dark"），
  // 这里不注入 CSS 覆盖（否则会和令牌打架），只负责**把默认皮肤真正刷上去**。
  // 🔴 坑：桌面端的 applySkin() 只在 initSkinPicker() 里调，而 initSkinPicker()
  //    只在「打开设置弹窗」时执行 → 网页端首屏 body 上没有 data-skin，
  //    酸绿令牌一条都不生效，页面永远是晨雾绿。必须在启动时自己补一次。
  function bootSkin() {
    var skin = "acid";
    try {
      // State 是 index.html 顶层 let，跨 script 可见（不是 window.State）。
      // defaultState() 给的就是 'acid'；用户手动选了晨雾绿才会是 ''，要尊重。
      if (typeof State !== "undefined" && State && typeof State.skin === "string") {
        skin = State.skin;
      }
    } catch (e) {}
    if (skin) document.body.dataset.skin = skin;
    else delete document.body.dataset.skin;
    window.__WB_SKIN_DEFAULT__ = skin || "";
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootSkin);
  } else {
    bootSkin();
  }

  // ---------- 5b) 网页端账密登录（2026-11-27）----------
  /* 为什么要自建一套登录：
     1) 站点搬到自有域名（知识不惑.cn）后，cloud-sdk 的会话存在 workbuddy.host 域下，
        跨域读不到，__wbToken() 恒为空 → 热点广场「初始化库存读取失败」；
     2) 浏览器直连云端 signin 会被 Origin 白名单拒：
        403 {"error":"access_denied","error_description":"the request origin is not allowed for this client"}
        —— 只有服务端发起的请求能过。所以登录交给本机后端 /api/auth/signin 代发。
     3) token 存 localStorage，其余业务代码一律不动（__wbToken 已优先返回它）。
     密码只在登录请求里过一遍，不落 localStorage、不记日志。 */
  var AUTH_CSS = "" +
    "#wbauth-pill{position:fixed;top:66px;right:14px;z-index:9000;display:flex;align-items:center;gap:6px;" +
    "padding:6px 12px;border-radius:999px;background:#C8FF00;color:#12210a;font:600 12px/1 " +
    "'PingFang SC','Microsoft YaHei',sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.14);" +
    "border:1px solid rgba(0,0,0,.06);user-select:none}" +
    "#wbauth-pill:hover{filter:brightness(1.05)}" +
    "#wbauth-pill.on{background:#fff;color:#2b3a22;font-weight:500;max-width:190px;overflow:hidden;" +
    "text-overflow:ellipsis;white-space:nowrap}" +
    "#wbauth-mask{position:fixed;inset:0;z-index:9500;background:rgba(16,26,12,.42);display:none;" +
    "align-items:center;justify-content:center;backdrop-filter:blur(2px)}" +
    "#wbauth-mask.on{display:flex}" +
    "#wbauth-card{width:340px;max-width:calc(100vw - 40px);background:#fff;border-radius:16px;padding:22px 22px 16px;" +
    "box-shadow:0 24px 60px rgba(0,0,0,.26);font:14px/1.5 'PingFang SC','Microsoft YaHei',sans-serif;color:#1b2416}" +
    "#wbauth-card h3{margin:0 0 6px;font-size:17px;font-weight:700}" +
    "#wbauth-card p.sub{margin:0 0 14px;font-size:12px;color:#6b7a5f;line-height:1.5}" +
    "#wbauth-card input{width:100%;box-sizing:border-box;height:38px;margin-bottom:10px;padding:0 12px;" +
    "border:1px solid #dde4d6;border-radius:9px;font-size:14px;outline:none;background:#fbfcf9}" +
    "#wbauth-card input:focus{border-color:#a8d400;background:#fff}" +
    "#wbauth-err{min-height:16px;font-size:12px;color:#c0392b;margin:0 0 6px}" +
    "#wbauth-go{width:100%;height:40px;border:0;border-radius:10px;background:#C8FF00;color:#12210a;" +
    "font-size:14px;font-weight:700;cursor:pointer}" +
    "#wbauth-go:disabled{opacity:.6;cursor:default}" +
    "#wbauth-later{margin-top:10px;text-align:center;font-size:12px;color:#8a9681;cursor:pointer}" +
    "#wbauth-later:hover{color:#4a5a3e}" +
    "#wbauth-card .wbauth-tabs{display:flex;gap:20px;margin:0 0 14px;font-size:15px;font-weight:700;color:#b6c0ad}" +
    "#wbauth-card .wbauth-tabs span{cursor:pointer;padding-bottom:6px;border-bottom:2px solid transparent}" +
    "#wbauth-card .wbauth-tabs span.on{color:#1b2416;border-bottom-color:#C8FF00}" +
    "#wbauth-card .wbauth-row{display:flex;gap:8px;align-items:center}" +
    "#wbauth-card .wbauth-row input{flex:1;margin-bottom:10px}" +
    "#wbauth-card .wbauth-mini{white-space:nowrap;height:38px;padding:0 12px;border:1px solid #dde4d6;" +
    "border-radius:9px;background:#fff;font-size:12px;font-weight:600;color:#3d4a33;cursor:pointer;" +
    "font-family:inherit;margin-bottom:10px}" +
    "#wbauth-card .wbauth-mini:disabled{opacity:.55;cursor:default}" +
    "#wbauth-r-go{width:100%;height:40px;border:0;border-radius:10px;background:#C8FF00;color:#12210a;" +
    "font-size:14px;font-weight:700;cursor:pointer;font-family:inherit}" +
    "#wbauth-r-go:disabled{opacity:.6;cursor:default}" +
    "#wbauth-r-err{min-height:16px;font-size:12px;color:#c0392b;margin:0 0 6px}" +
    "#wbauth-card .sub b{color:#1b2416}";

  function authUi() {
    var st = document.createElement("style");
    st.id = "wb-auth-css";
    st.textContent = AUTH_CSS;
    (document.head || document.documentElement).appendChild(st);

    var pill = document.createElement("div");
    pill.id = "wbauth-pill";
    var mask = document.createElement("div");
    mask.id = "wbauth-mask";
    mask.innerHTML =
      '<div id="wbauth-card">' +
      '<div class="wbauth-tabs">' +
      '<span data-tab="login" class="on">登录</span>' +
      '<span data-tab="reg">注册</span>' +
      "</div>" +
      '<div class="wbauth-f" data-f="login">' +
      '<p class="sub">登录后同步云端热点库存、按积分生图；写作和配图填自己的 Key 不用登录。</p>' +
      '<input id="wbauth-u" type="text" placeholder="邮箱 / 手机号" autocomplete="username">' +
      '<input id="wbauth-p" type="password" placeholder="密码" autocomplete="current-password">' +
      '<div id="wbauth-err"></div>' +
      '<button id="wbauth-go">登录</button>' +
      "</div>" +
      '<div class="wbauth-f" data-f="reg" style="display:none">' +
      '<p class="sub">新用户注册即开通 <b>24 小时体验</b>，到账 <b>10 积分</b>（生图 3 分/张，可出 3 张）。</p>' +
      '<input id="wbauth-r-id" type="text" placeholder="邮箱 / 手机号" autocomplete="username">' +
      '<div class="wbauth-row">' +
      '<input id="wbauth-r-code" type="text" placeholder="验证码" inputmode="numeric" autocomplete="one-time-code">' +
      '<button id="wbauth-r-send" class="wbauth-mini" type="button">获取验证码</button>' +
      "</div>" +
      '<input id="wbauth-r-pwd" type="password" placeholder="设置密码（至少 6 位）" autocomplete="new-password">' +
      '<div id="wbauth-r-err"></div>' +
      '<button id="wbauth-r-go" type="button">注册并开通体验</button>' +
      "</div>" +
      '<div id="wbauth-later">先不用，稍后再说</div>' +
      "</div>";
    document.body.appendChild(pill);
    document.body.appendChild(mask);

    var u = mask.querySelector("#wbauth-u");
    var p = mask.querySelector("#wbauth-p");
    var err = mask.querySelector("#wbauth-err");
    var go = mask.querySelector("#wbauth-go");
    // ---- 注册 tab ----
    var rId = mask.querySelector("#wbauth-r-id");
    var rCode = mask.querySelector("#wbauth-r-code");
    var rPwd = mask.querySelector("#wbauth-r-pwd");
    var rSend = mask.querySelector("#wbauth-r-send");
    var rGo = mask.querySelector("#wbauth-r-go");
    var rErr = mask.querySelector("#wbauth-r-err");
    var regVid = "";

    /* 注册三步走（云端强制）：发验证码 → 换 verification_token → 建号。
       建号 succeeds 后服务端顺手调 trial_auto_open，24 小时体验 + 10 积分自动到账。 */
    function sendOtp() {
      var id = (rId.value || "").trim();
      if (!id) { rErr.textContent = "请先填邮箱或手机号"; return; }
      rSend.disabled = true;
      rSend.textContent = "发送中…";
      rErr.textContent = "";
      _fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ident: id })
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j || !j.ok) {
          rErr.textContent = (j && (j.message || j.error)) || "验证码没发出去";
          rSend.disabled = false; rSend.textContent = "重新获取";
          return;
        }
        if (j.is_user) {
          rErr.textContent = "这个账号已经注册过了，切到「登录」直接登就行";
          rSend.disabled = false; rSend.textContent = "获取验证码";
          return;
        }
        regVid = j.verification_id;
        var left = 60;
        rSend.textContent = left + "s 后重发";
        var t = setInterval(function () {
          left -= 1;
          if (left <= 0) { clearInterval(t); rSend.disabled = false; rSend.textContent = "重新获取"; return; }
          rSend.textContent = left + "s 后重发";
        }, 1000);
        try { rCode.focus(); } catch (e) {}
      }).catch(function () {
        rErr.textContent = "网络异常，稍后再试";
        rSend.disabled = false; rSend.textContent = "获取验证码";
      });
    }

    function submitReg() {
      var id = (rId.value || "").trim();
      var code = (rCode.value || "").trim();
      var pwd = rPwd.value || "";
      if (!id || !code || !pwd) { rErr.textContent = "账号、验证码、密码都要填"; return; }
      if (pwd.length < 6) { rErr.textContent = "密码至少 6 位"; return; }
      if (!regVid) { rErr.textContent = "请先点「获取验证码」"; return; }
      rGo.disabled = true;
      rGo.textContent = "注册中…";
      rErr.textContent = "";
      _fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verification_id: regVid, code: code })
      }).then(function (r) { return r.json(); }).then(function (v) {
        if (!v || !v.ok) {
          rErr.textContent = (v && (v.message || v.error)) || "验证码不对";
          rGo.disabled = false; rGo.textContent = "注册并开通体验";
          return null;
        }
        return _fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ident: id, password: pwd, verification_token: v.verification_token })
        }).then(function (r) { return r.json(); }).then(function (s) {
          if (!s || !s.ok) {
            rErr.textContent = (s && (s.message || s.error)) || "注册没成功";
            rGo.disabled = false; rGo.textContent = "注册并开通体验";
            return;
          }
          try {
            localStorage.setItem(AUTH_KEY, JSON.stringify({
              t: s.token, e: Number(s.exp) || 0, u: s.username || id
            }));
          } catch (e) {}
          var tr = s.trial || {};
          rGo.textContent = (tr && tr.granted)
            ? "✅ 已到账 " + tr.granted + " 积分，正在进入…"
            : "✅ 注册成功，正在进入…";
          setTimeout(function () { location.reload(); }, 1000);
        });
      }).catch(function () {
        rErr.textContent = "网络异常，稍后再试";
        rGo.disabled = false; rGo.textContent = "注册并开通体验";
      });
    }

    function switchTab(name) {
      var tabs = mask.querySelectorAll(".wbauth-tabs span");
      for (var i = 0; i < tabs.length; i++) {
        tabs[i].className = (tabs[i].getAttribute("data-tab") === name) ? "on" : "";
      }
      var fs = mask.querySelectorAll(".wbauth-f");
      for (var k = 0; k < fs.length; k++) {
        fs[k].style.display = (fs[k].getAttribute("data-f") === name) ? "" : "none";
      }
      err.textContent = ""; rErr.textContent = "";
      setTimeout(function () { (name === "reg" ? rId : u).focus(); }, 30);
    }

    function paint() {
      var a = authLoad();
      if (a) {
        pill.className = "on";
        pill.textContent = (a.u || "已登录") + " · 退出";
        pill.title = "点击退出登录";
      } else {
        pill.className = "";
        pill.textContent = "未登录 · 登录";
        pill.title = "登录会员账号，读取云端热点";
      }
    }
    function open_() {
      err.textContent = "";
      mask.classList.add("on");
      setTimeout(function () { u.focus(); }, 30);
    }
    function close_() { mask.classList.remove("on"); }
    /* 🔴 2026-12-02：token 2h 过期后生图扣费返回 rpc_error / need_login，
       业务面板需要直接弹登录框（不能只提示「请登录」让用户自己找胶囊）。
       暴露给 index.html 的生图失败回执调用。 */
    window.__wbOpenLogin = open_;

    function submit() {
      var uv = (u.value || "").trim();
      var pv = p.value || "";
      if (!uv || !pv) { err.textContent = "账号和密码都要填"; return; }
      go.disabled = true;
      go.textContent = "登录中…";
      err.textContent = "";
      _fetch("/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: uv, password: pv })
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j || !j.ok || !j.token) {
          err.textContent = (j && (j.message || j.error)) || "登录失败";
          go.disabled = false;
          go.textContent = "登录";
          return;
        }
        try {
          localStorage.setItem(AUTH_KEY, JSON.stringify({
            t: j.token, e: Number(j.exp) || 0, u: j.username || uv
          }));
        } catch (e) {}
        p.value = "";
        go.textContent = "已登录";
        // 全量刷新：热点库存、积分、生图通道都按登录态重新初始化
        setTimeout(function () { location.reload(); }, 400);
      }).catch(function (e) {
        err.textContent = "网络异常，稍后再试";
        go.disabled = false;
        go.textContent = "登录";
      });
    }

    pill.addEventListener("click", function () {
      if (authLoad()) {
        localStorage.removeItem(AUTH_KEY);
        _token = "";
        _HOTSPOT_CACHE = { at: 0, items: null };
        paint();
        location.reload();
        return;
      }
      open_();
    });
    go.addEventListener("click", submit);
    rSend.addEventListener("click", sendOtp);
    rGo.addEventListener("click", submitReg);
    rCode.addEventListener("keydown", function (e) { if (e.key === "Enter") rPwd.focus(); });
    rPwd.addEventListener("keydown", function (e) { if (e.key === "Enter") submitReg(); });
    var tabEls = mask.querySelectorAll(".wbauth-tabs span");
    for (var ti = 0; ti < tabEls.length; ti++) {
      tabEls[ti].addEventListener("click", function () {
        switchTab(this.getAttribute("data-tab"));
      });
    }
    p.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    u.addEventListener("keydown", function (e) { if (e.key === "Enter") p.focus(); });
    mask.addEventListener("click", function (e) { if (e.target === mask) close_(); });
    mask.querySelector("#wbauth-later").addEventListener("click", function () {
      try { localStorage.setItem("buhuo_auth_later_v1", String(Date.now())); } catch (e) {}
      close_();
    });

    paint();

    /* 首次打开自动弹一次：热点广场没登录只会显示「初始化库存读取失败」，
       与其让人先去点热点再猜原因，不如开门见山。24 小时内不再自动弹。 */
    if (!authLoad()) {
      var later = 0;
      try { later = Number(localStorage.getItem("buhuo_auth_later_v1") || 0); } catch (e) {}
      if (!later || Date.now() - later > 86400000) {
        setTimeout(open_, 900);
      }
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", authUi);
  } else {
    authUi();
  }

  // ---------- 5c) 生图结果桥接（2026-11-27）----------
  /* 桌面端由 Python 后端把图存盘，前端用 /images/<fn> 取；网页端 wbgen 直连 KG API，
     拿到的是 dataURL，index.html 渲染时仍写 /images/<fn> → 全部 404，
     用户看到的就是「生成了但图是空的、下载也没反应」。这里补三件事：
       ① 出图后把 dataURL POST 到 /api/img-cache 落盘（刷新后还在）
       ② 页面里 /images/ 开头的 src 改写成 /imgcache/
       ③ 接管「⬇下载」，用 <a download> 直接存到本机                        */
  function initImgBridge() {
    function rewrite() {
      var list = document.querySelectorAll('img[src^="/images/"]');
      for (var i = 0; i < list.length; i++) {
        var s = list[i].getAttribute("src") || "";
        var name = s.slice("/images/".length).split("?")[0];
        if (!name) continue;
        list[i].setAttribute("src", "/imgcache/" + name);
      }
    }
    rewrite();
    var pending = false;
    try {
      new MutationObserver(function () {
        if (pending) return;
        pending = true;
        setTimeout(function () { pending = false; rewrite(); }, 80);
      }).observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {}

    document.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest
        ? ev.target.closest('[data-action="imgCardDownload"]') : null;
      if (!btn) return;
      var idx = parseInt(btn.getAttribute("data-idx") || "-1", 10);
      var st = (typeof State !== "undefined" && State) ? State : window.State;
      var rec = st && st.generatedImages ? st.generatedImages[idx] : null;
      if (!rec || !rec.filename) return;
      ev.preventDefault();
      ev.stopPropagation();
      var a = document.createElement("a");
      a.href = "/imgcache/" + encodeURIComponent(rec.filename);
      a.download = rec.filename;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 300);
    }, true);
  }

  // ---------- 5d) 模型预设 + Key（网页端：清单在本地，Key 进云端保险箱）----------
  /* 桌面端预设走 /api/presets/writing/*（本机 JSON 文件），网页端这些端点被 stub 成空成功
     → 下拉是空的、Key「保存」看着成功但没存下 → 写作必然 need_key。
     网页端换个存法：
       · 预设清单（名称/BaseURL/模型名）存 localStorage（不进云端，无敏感信息）
       · 真 Key 进云端保险箱 /api/byok/save 的 writing 槽（AES-256-GCM，服务端代调时才取明文）
     因此网页端要能 AI 写作，必须「登录 + 在设置里填一次 Key」。 */
  var PRESET_LS = "buhuo_web_presets_v1";
  var BUILTIN_PRESETS = [
    { id: "deepseek-flash", name: "Deepseek", model: "deepseek-chat",
      base_url: "https://api.deepseek.com/v1", builtin: true, is_default: true },
    { id: "qwen-plus", name: "通义千问", model: "qwen-plus",
      base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1", builtin: true },
    { id: "kimi", name: "Kimi", model: "moonshot-v1-8k",
      base_url: "https://api.moonshot.cn/v1", builtin: true },
    { id: "glm", name: "智谱 GLM", model: "glm-4-plus",
      base_url: "https://open.bigmodel.cn/api/paas/v4", builtin: true },
    { id: "doubao", name: "豆包", model: "doubao-pro-32k",
      base_url: "https://ark.cn-beijing.volces.com/api/v3", builtin: true }
  ];

  function presetMine() {
    try { return JSON.parse(localStorage.getItem(PRESET_LS) || "[]") || []; } catch (e) { return []; }
  }
  function presetAll() { return BUILTIN_PRESETS.concat(presetMine()); }
  function presetFind(id) {
    var all = presetAll();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function vaultCall(path, payload) {
    var tok = window.__wbToken();
    if (!tok) return Promise.resolve({ ok: false, error: "NOT_SIGNED_IN", message: "先登录" });
    return _fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-token": tok },
      body: JSON.stringify(payload || {})
    }).then(function (r) { return r.json(); }).catch(function () {
      return { ok: false, error: "NET" };
    });
  }

  function presetsHandle(act, bd) {
    if (act === "list") {
      return vaultCall("/api/byok/list", {}).then(function (j) {
        var w = null;
        var keys = (j && j.keys) || [];
        for (var i = 0; i < keys.length; i++) if (keys[i].slot === "writing") w = keys[i];
        var presets = presetAll().map(function (p) {
          return {
            id: p.id, name: p.name, model: p.model, base_url: p.base_url,
            builtin: !!p.builtin, is_default: !!p.is_default,
            has_key: !!(w && w.key_tail),
            key_preview: w && w.key_tail ? ("sk-****" + String(w.key_tail).slice(-4)) : ""
          };
        });
        return { success: true, presets: presets, signed_in: !!window.__wbToken() };
      });
    }
    if (act === "add") {
      var mine = presetMine();
      var nid = bd.id || ("web_" + Date.now());
      mine.push({
        id: nid, name: bd.name || "自定义模型",
        base_url: bd.base_url || "", model: bd.model || ""
      });
      try { localStorage.setItem(PRESET_LS, JSON.stringify(mine)); } catch (e) {}
      if (!bd.api_key) return Promise.resolve({ success: true, id: nid });
      return vaultCall("/api/byok/save", {
        slot: "writing", key: bd.api_key, name: bd.name || "",
        base_url: bd.base_url || "", model: bd.model || ""
      }).then(function (r) {
        return r && r.ok ? { success: true, id: nid }
          : { success: false, error: (r && r.message) || "Key 没存进云端" };
      });
    }
    if (act === "update") {
      var p = presetFind(bd.id);
      var base = bd.base_url || (p && p.base_url) || "";
      var model = bd.model || (p && p.model) || "";
      var mine2 = presetMine();
      var hit = false;
      for (var k = 0; k < mine2.length; k++) {
        if (mine2[k].id === bd.id) {
          hit = true;
          if (bd.name) mine2[k].name = bd.name;
          if (bd.base_url) mine2[k].base_url = bd.base_url;
          if (bd.model) mine2[k].model = bd.model;
        }
      }
      if (hit) { try { localStorage.setItem(PRESET_LS, JSON.stringify(mine2)); } catch (e) {} }
      if (!bd.api_key) return Promise.resolve({ success: true });
      return vaultCall("/api/byok/save", {
        slot: "writing", key: bd.api_key,
        name: (bd.name || (p && p.name) || ""), base_url: base, model: model
      }).then(function (r) {
        return r && r.ok ? { success: true }
          : { success: false, error: (r && r.message) || "Key 没存进云端" };
      });
    }
    if (act === "delete") {
      var left = presetMine().filter(function (x) { return x.id !== bd.id; });
      try { localStorage.setItem(PRESET_LS, JSON.stringify(left)); } catch (e) {}
      return Promise.resolve({ success: true });
    }
    if (act === "test") {
      var p2 = presetFind(bd.id);
      return vaultCall("/api/byok/test", {
        base_url: bd.base_url || (p2 && p2.base_url) || "",
        model: bd.model || (p2 && p2.model) || "",
        api_key: bd.api_key || ""
      }).then(function (j) {
        if (j && j.ok) return { success: true, message: j.message || "连通" };
        return { success: false, error: (j && (j.message || j.error)) || "测试失败" };
      });
    }
    return Promise.resolve({ success: false, error: "unknown_action" });
  }

  function initWebBridges() {
    initImgBridge();
    initSettingsEntry();
    initWxScanWeb();
    relaxInputs();
    initContactEntry();
  }

  /* 🔴 2026-11-27 胜元拍板：左侧导航加「联系我」——点击弹窗显示全平台名称、
     二维码添加方式、个人微信。走注入层实现，两端 index.html 同源不动。
     三个要点：①弹窗用现成 bh-modal 风格；②入口用 MutationObserver 挂住 renderRail
     的每次重绘（切板块会重建 #rail，一次性插入会被冲掉）；③二维码指向 /static/
     下的本地图（此前网页端漏部署导致裂图，本次一并补上）。 */
  function initContactEntry() {
    // 1) 样式
    var css = document.createElement("style");
    css.id = "wb-contact-css";
    css.textContent =
      /* 高于登录遮罩 9500：未登录访客从遮罩内点「联系我」也能看到弹窗 */
      '#contact-modal{z-index:9999}' +
      '#contact-modal .bh-modal-card{max-width:430px;text-align:center}' +
      '#contact-modal .ct-qr{width:210px;height:210px;object-fit:contain;border-radius:12px;' +
      'border:1px solid var(--hairline,#e3e3e3);background:#fff;display:block;margin:6px auto 14px}' +
      '#contact-modal .ct-name{font-size:15px;font-weight:800;color:var(--pri,#2b3a22);margin:2px 0 4px}' +
      '#contact-modal .ct-row{font-size:.85rem;line-height:1.9;color:var(--text-2,#666)}' +
      '#contact-modal .ct-wx{display:inline-block;font-size:1rem;font-weight:800;letter-spacing:.5px;' +
      'background:rgba(43,58,34,.08);padding:5px 14px;border-radius:8px;color:var(--pri,#2b3a22);margin:4px 0}' +
      '#contact-modal .ct-plats{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:8px 0 4px}' +
      '#contact-modal .ct-plat{font-size:.78rem;padding:4px 10px;border-radius:999px;' +
      'background:var(--bg,#f4f4f4);color:var(--text-2,#555)}';
    (document.head || document.documentElement).appendChild(css);

    // 2) 弹窗 DOM
    if (!document.getElementById("contact-modal")) {
      var m = document.createElement("div");
      m.id = "contact-modal";
      m.className = "bh-modal";
      m.innerHTML = '<div class="bh-modal-card">' +
        '<div class="bh-modal-title">📮 联系我</div>' +
        '<div class="bh-modal-sub">全平台同名 · 扫码添加个人微信</div>' +
        '<img class="ct-qr" src="/static/qrcode_sydm628.jpg" alt="微信二维码">' +
        '<div class="ct-name">孔不惑AIko</div>' +
        '<div class="ct-plats"><span class="ct-plat">抖音</span><span class="ct-plat">小红书</span>' +
        '<span class="ct-plat">视频号</span><span class="ct-plat">公众号</span></div>' +
        '<div class="ct-row">全平台名称均为 <b>孔不惑AIko</b></div>' +
        '<div class="ct-row" style="margin-top:8px">个人微信</div>' +
        '<div class="ct-wx">sydm628</div>' +
        '<div class="ct-row" style="font-size:.76rem;color:var(--text-3,#999);margin-top:6px">扫上方二维码或搜微信号添加</div>' +
        '<div class="bh-modal-actions" style="margin-top:16px"><button class="btn btn-sm" id="contact-close">关闭</button></div>' +
        '</div>';
      document.body.appendChild(m);
      m.addEventListener("click", function (e) { if (e.target === m) m.classList.remove("show"); });
      m.querySelector("#contact-close").addEventListener("click", function () { m.classList.remove("show"); });
    }

    // 3) 暴露打开函数
    window.openContact = function () {
      var el = document.getElementById("contact-modal");
      if (el) el.classList.add("show");
    };

    // 4) 入口按钮：挂住 renderRail 的每次重绘
    function injectBtn() {
      var rail = document.getElementById("rail");
      if (!rail) return;
      if (rail.querySelector(".wb-contact-btn")) return;   // 已注入，避免重复
      var foot = rail.querySelector(".rail-foot");
      var btn = document.createElement("button");
      btn.className = "rail-btn wb-contact-btn";
      btn.setAttribute("data-module", "contact");
      btn.setAttribute("onclick", "window.openContact&&window.openContact()");
      btn.innerHTML = '<span class="rb-ico">📮</span><span class="rb-txt">联系我</span>';
      if (foot && foot.parentNode) foot.parentNode.insertBefore(btn, foot);
      else rail.appendChild(btn);
    }
    injectBtn();
    try {
      new MutationObserver(injectBtn).observe(document.getElementById("rail") || document.body,
        { childList: true, subtree: true });
    } catch (e) {
      // rail 尚未就绪时退化：DOMContentLoaded 再试一次
      document.addEventListener("DOMContentLoaded", injectBtn);
    }

    // 5) 登录遮罩（z-index 9500）会盖住整个侧栏，未登录访客点不到「联系我」。
    //    联系方式本就是公开信息，所以在遮罩内也放一个入口。
    function injectMaskEntry() {
      var mask = document.getElementById("wbauth-mask");
      if (!mask || mask.querySelector(".wb-contact-mask-btn")) return;
      var card = mask.querySelector(".bh-modal-card") || mask.firstElementChild || mask;
      var a = document.createElement("div");
      a.className = "wb-contact-mask-btn";
      a.style.cssText = "margin-top:12px;text-align:center;font-size:.82rem;color:#2b3a22;" +
        "cursor:pointer;text-decoration:underline;font-weight:700";
      a.textContent = "📮 联系我 / 加微信";
      a.addEventListener("click", function (e) {
        e.stopPropagation();
        window.openContact && window.openContact();
      });
      card.appendChild(a);
    }
    injectMaskEntry();
    document.addEventListener("DOMContentLoaded", injectMaskEntry);
    try {
      new MutationObserver(injectMaskEntry).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  /* 🔴 2026-11-27 胜元拍板 BUG4：网页端排版太紧凑，「尤其是输入框」。
     根因：真相源共享控件选择器只列了 input[type=text|password|number]，没列 type=url，
     所以「粘贴文章链接」#rw-url 拿不到 padding:8px 12px，placeholder 紧贴边框；
     大 textarea（#rw-text/#dx-input）虽继承 padding:8px 12px，但 13px 字配 8px 内边距偏挤。
     网页端全屏浏览器、比桌面窗口更宽，理应更松。这里注入网页端专属宽松样式，
     不动 index.html —— 桌面端保持原样，两端同源纪律不变。 */
  function relaxInputs() {
    var s = document.createElement("style");
    s.id = "wb-relax-inputs";
    s.textContent =
      /* url/email 补进共享控件口径：让 #rw-url 与 text 输入框拿到同样的内边距 */
      'input[type="url"],input[type="email"]{font-family:inherit;font-size:13px;padding:10px 14px;' +
      'border-radius:var(--radius-sm,12px);border:1px solid var(--hairline,#333);' +
      'background:var(--card-solid,transparent);color:var(--text,#eee);outline:none}' +
      /* 卡片内首行不再贴顶 */
      '#panels .card>.form-row:first-child{margin-top:10px}' +
      '#panels .card .form-row{margin-bottom:14px}' +
      /* 两个大输入框：加大内边距与行距，文字不再挤成一团 */
      '#rw-text,#dx-input{padding:14px 16px!important;line-height:1.95!important;min-height:170px!important}';
    (document.head || document.documentElement).appendChild(s);
  }

  /* 🔴 2026-11-27 胜元拍板 BUG1：网页端「扫码授权公众号」点了报「打开窗口失败」。
     根因：桌面端靠本地后端 /api/wx/scan/start 开登录窗并把凭证存本机；网页端没有这个
     能力，端点被 stub 成空对象 → 前端 !d.success → 兜底显示「打开窗口失败」，还配一句
     误导性的「凭证只存本机、不上传」（网页端 Key 其实进云端保险箱）。
     网页端没有等价替代（后端只有账密/验证码登录，拿不到公众号后台数据），所以不伪造一个
     永远失败的功能 —— 直接覆盖全局 wxScanStart，给明确、可执行的提示。
     内联 onclick="wxScanStart()" 点击时查的是 window.wxScanStart，覆盖即生效；不动 index.html。 */
  function initWxScanWeb() {
    window.wxScanStart = function () {
      var ov = document.getElementById("ws-scan-ov");
      if (ov) ov.remove();
      ov = document.createElement("div");
      ov.id = "ws-scan-ov";
      ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center";
      ov.innerHTML = '<div style="background:var(--card,#1c1c1c);color:var(--text,#eee);border-radius:14px;padding:22px 24px;max-width:340px;width:90%;box-shadow:0 10px 40px rgba(0,0,0,.35)">' +
        '<div style="font-size:1rem;font-weight:800;margin-bottom:8px">📱 扫码授权公众号</div>' +
        '<div style="font-size:.82rem;line-height:1.7;color:var(--text-2,#bbb)">网页端暂不支持扫码授权。公众号数据授权需要在<b>桌面端</b>完成（会打开微信登录窗并把凭证存在本机）。</div>' +
        '<div style="font-size:.76rem;line-height:1.6;color:var(--text-3,#888);margin-top:10px">网页端可用：文本模型、写作/改写、去AI味等已配置好 Key 的功能照常使用。</div>' +
        '<div style="display:flex;gap:8px;margin-top:16px"><button class="btn btn-sm" id="ws-scan-cancel" style="flex:1">知道了</button></div></div>';
      document.body.appendChild(ov);
      document.getElementById("ws-scan-cancel").onclick = function () { ov.remove(); };
      ov.addEventListener("click", function (e) { if (e.target === ov) ov.remove(); });
    };
  }

  /* ---------- 5e) 设置入口（2026-11-27）----------
     桌面端靠侧栏「⚙ 设置」模块打开 #settings-modal，网页端那个入口被隐藏了
     （里面全是本机项），结果文本模型 Key / 公众号上传两个「网页端也需要」的配置
     没有入口 —— 用户只能看到右侧的「提示词模板」面板。
     这里补一个左下角浮动按钮，直接调桌面端现成的 openSettings()，不复制任何逻辑。 */
  function initSettingsEntry() {
    var b = document.createElement("div");
    b.id = "wbset-btn";
    b.textContent = "⚙ 设置";
    b.title = "文本模型 Key / 公众号上传 / 出图计费";
    document.body.appendChild(b);
    b.addEventListener("click", function () {
      if (typeof window.openSettings === "function") {
        try { window.openSettings(); return; } catch (e) {}
      }
      try { toast("设置面板没加载出来，刷新页面再试", "warn"); } catch (e) {}
    });

    /* 弹窗顶部那句「密钥只保存在本机」在网页端是错的：Key 进了云端保险箱。
       包一层 openSettings，打开后把文案换掉（不动 index.html，两端同源）。 */
    var origOpen = window.openSettings;
    function tune() {
      var sub = document.querySelector("#settings-modal .bh-modal-sub");
      if (sub) {
        sub.textContent = "网页端：Key 加密存放在云端保险箱（AES-256-GCM），只在服务端代调模型时取明文 —— 不写日志、不回传前端。";
      }
    }
    if (typeof origOpen === "function") {
      window.openSettings = function () {
        var r = origOpen.apply(this, arguments);
        setTimeout(tune, 80);
        return r;
      };
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWebBridges);
  } else {
    initWebBridges();
  }

  window.__WB_ADAPTER__ = true;

  // ---------- 6) 强制隐藏（CSS !important，不受 JS 重渲染影响）----------
  // JS 的 setStyle 会被后续渲染覆盖，用样式表兜底最稳。
  var HIDE_CSS = "" +
    "#ws-set-btn{display:none !important}" +
    "#lm-guide{display:none !important}" +
    /* 侧栏底部的「⚙ 设置」：v4 分组后由 renderRail 统一产出（class rail-foot），
       网页端不显示本机设置入口（胜元 2026-11-26 拍板「本机功能侧栏不显示」）。
       🔴 用 CSS 兜住而不是改 index.html —— 这样桌面端源码可以带设置入口，两端同源。 */
    "#rail .rail-foot,#rail .rail-sec{display:none !important}" +
    '[data-module="comic-topic"],[data-module="comic-script"],[data-module="comic-image"],' +
    '[data-module="comic-export"],[data-module="comic-ip"],[data-module="settings"]' +
    "{display:none !important}" +
    /* 板块切换器里的「漫画号」：网页端不做漫画（胜元 2026-11-26 拍板） */
    '#ws-sector [data-sector="comic"],#nav-comic,#rail [data-sector="comic"]{display:none !important}' +
    /* 网页端没有本机磁盘：「打包 zip」「打开文件夹」两个按钮点了只会报错，直接不显示。
       单张「⬇下载」由 initImgBridge 接管（<a download> 存到浏览器下载目录）。 */
    '[data-action="imgCardZipAll"],[data-action="imgCardFolder"]{display:none !important}' +
    /* 🔴 2026-11-27 胜元拍板：网页端不做本地模型、不要使用教程 ——
       ①去AI味页底部「本地模型」卡片 + 引擎切换里的「本地模型」按钮：网页端文本推理走用户
       自定义 Deepseek（BYOK），没有本机 12B 模型，留着点了必报「本地模型未就绪」。
       ②「使用教程」整个模块：那是桌面端「本机激活 + 双模式工作流」的产物，网页端已改云端
       账号登录 + BYOK 保险箱，口径过时（还写着「密钥只存本机」）。隐藏而非删 DOM，桌面端源码不动。
       v4 导航用 data-mod、旧侧栏用 data-module，两种属性都要盖住。 */
    '#dx-model-card,#dx-local{display:none !important}' +
    '[data-module="tutorial"],[data-mod="tutorial"],#mod-tutorial{display:none !important}' +
    /* 🔴 2026-11-27 胜元拍板：网页端不要「生态驾驶舱」——它是桌面端 cockpit_router 的
       本机页面，网页端 /cockpit 只有 404 白屏。盖住：模块面板 + 旧侧栏入口 +
       v4 热点广场侧栏的 cockpit 导航项（.pv-ni[data-mod=cockpit]），并把它所在的
       「01 / OVERVIEW」整组一起藏（:has，Chrome 105+）。隐藏而非删 DOM，两端源码不动。 */
    '#mod-cockpit,#nav-cockpit,[data-module="cockpit"],[data-mod="cockpit"],' +
    '.pv-ni[data-mod="cockpit"],.pv-ng:has(.pv-ni[data-mod="cockpit"]){display:none !important}' +
    /* 🔴 2026-11-27 胜元拍板：热点广场走「本地抓取 → 云端 → 网页端同步」只读口径，
       不做站内抓取/不扣积分。以下几个按钮在网页端走断链端点（/api/feed/detail、
       /api/feed/refresh-async、/api/feed/enrich-covers），点了只会失败或误导「已扣5分」，
       统一隐藏；「查看全部/一键同款/二创」保留（都是本地库存 0 分）。 */
    '[data-plat-act="rewrite"],[data-feed-act="fix-all"],' +
    'button[data-feed-act="ocr"],button[data-feed-act="ocr-run"]{display:none !important}' +
    /* 设置弹窗里属于「本机」的部分（本地模型 / 授权状态 / 生图密钥 / 朱雀 / 清缓存），
       网页端没有对应能力 —— 留着点了就是报错，直接不显示。 */
    '#llm-panel,#llm-toggle-btn,#set-lic-info,#set-clear-cache-btn{display:none !important}' +
    'button[onclick="cacheClear()"]{display:none !important}' +
    /* 🔴 2026-11-27 胜元拍板：网页端设置弹窗只保留三块 ——
       「📝 文本模型 / ☁️ 云端账号 / 📤 微信公众号素材上传」，
       其余（授权状态 / 皮肤 / Token 用量 / 本地去AI味 / 出图计费 / 生图密钥 / 朱雀 /
       主功能模型通道 / 小红书 Cookie / 平台登录态 / 作品目录 / 作品与缓存）全部隐藏。
       :has() 需 Chrome 105+，网页端用户均为现代浏览器；隐藏而非删 DOM，桌面端源码不动。 */
    '#settings-modal .bh-field:has(#set-lic-info),' +
    '#settings-modal .bh-field:has(#skin-picker),' +
    '#settings-modal .bh-field:has(#token-stats-box),' +
    '#settings-modal .bh-field:has(#llm-panel),' +
    '#settings-modal .bh-field[data-page-node-id="img-billing-field"],' +
    '#settings-modal .bh-field[data-page-node-id="axFO56N5mzsSZj1ohe9shq"],' +
    '#settings-modal .bh-field[data-page-node-id="zhuque-key-field"],' +
    '#settings-modal .bh-field[data-page-node-id="zhuque-gw-field"],' +
    '#settings-modal .bh-field:has(#set-channel-writing),' +
    '#settings-modal .bh-field:has(#set-xhs-cookie),' +
    '#ext-cookie-card,' +
    '#settings-modal .bh-field:has(#set-works-dir),' +
    '#settings-modal .bh-field:has(#set-clear-cache-btn),' +
    /* 弹窗底部「密钥仅保存在你本机浏览器（localStorage）」对网页端不成立（Key 在云端保险箱） */
    '#settings-modal div[data-page-node-id="oIVhecTTImhyC4DKp35DZK"]' +
    '{display:none !important}' +
    /* 设置入口：左下角浮动按钮（桌面端侧栏那个入口在网页端被隐藏） */
    '#wbset-btn{position:fixed;left:16px;bottom:16px;z-index:9000;display:flex;align-items:center;' +
    'gap:4px;padding:7px 13px;border-radius:999px;background:rgba(255,255,255,.92);color:#2b3a22;' +
    "font:600 12px/1 'PingFang SC','Microsoft YaHei',sans-serif;cursor:pointer;" +
    'box-shadow:0 4px 14px rgba(0,0,0,.12);border:1px solid rgba(0,0,0,.06);user-select:none}' +
    '#wbset-btn:hover{background:#fff;box-shadow:0 6px 18px rgba(0,0,0,.16)}';
  var hs = document.createElement("style");
  hs.id = "wb-hide-css";
  hs.textContent = HIDE_CSS;
  (document.head || document.documentElement).appendChild(hs);

  // ---------- 7) 「我的设定 · 提示词模板」默认收起 ----------
  /* 桌面端 openModule() 每次打开模块都会 sw.classList.add('on') 把右侧 318px 面板推出来
     （见 index.html 约 20174 行）。桌面窗口宽，那样合理；网页端是全屏浏览器，
     1440 屏被吃掉 318px 后瀑布流直接从 4 列掉到 3 列。胜元 2026-11-26 拍板：
     网页端默认收起，只保留右侧绿色竖条标签，点它照常展开，功能一点不少。

     实现靠 MutationObserver 撤 .on，而不是改 index.html —— 保证两端同一份源码。
     🔴 必须区分「用户主动点开」和「代码自动加」：前者要保留，否则面板永远打不开。
        判据是最近 400ms 内有没有点过 .sw-tab。 */
  (function () {
    function initSetwin() {
      var sw = document.getElementById("setwin");
      if (!sw) return;
      document.addEventListener("click", function (ev) {
        var t = ev.target;
        if (t && t.closest && t.closest("#setwin .sw-tab")) window.__wbSetwinUser = Date.now();
      }, true);
      try {
        new MutationObserver(function () {
          if (!sw.classList.contains("on")) return;
          var t = window.__wbSetwinUser || 0;
          if (Date.now() - t < 400) return;     // 用户刚点的，放行
          sw.classList.remove("on");
          if (document.body) document.body.dataset.setwin = "off";
        }).observe(sw, { attributes: true, attributeFilter: ["class"] });
      } catch (e) {}
    }
    /* adapter 在 <head> 里同步执行，#setwin 在 body 里还没解析 → 必须等 DOM 就绪 */
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initSetwin);
    } else {
      initSetwin();
    }
  })();
})();
