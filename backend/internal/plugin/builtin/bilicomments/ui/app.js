/* B 站评论面板。
 *
 * 运行在沙箱 iframe 里：自身不能联网，出网一律走 krss.net（宿主代理，需 network 权限）。
 * 取数走 B 站老接口，无登录态可用、无需 wbi 签名（实测 2026-11）：
 *   x/web-interface/view?bvid=  → data.aid
 *   x/v2/reply?type=1&oid=<aid>&sort=2&ps=20&pn=1 → data.replies + data.page.count
 * 安全：正文一律 textContent 写入，绝不拼 innerHTML，避免 XSS。
 */
(function () {
  "use strict";

  var krss = window.krss;
  var appEl = document.getElementById("app");
  var statusEl = document.getElementById("status");
  var listEl = document.getElementById("list");
  var footerEl = document.getElementById("footer");

  var BILI_HEADERS = {
    referer: "https://www.bilibili.com/",
    "user-agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  };

  var locale = "zh";

  function setState(s) {
    appEl.setAttribute("data-state", s);
  }

  function applyTheme(theme) {
    if (!theme) return;
    var root = document.documentElement;
    Object.keys(theme).forEach(function (k) {
      var v = theme[k];
      if (typeof v === "string" && v) root.style.setProperty(k, v);
    });
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function make(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function formatCount(n) {
    var num = Number(n) || 0;
    try {
      return new Intl.NumberFormat(locale === "en" ? "en-US" : "zh-CN").format(num);
    } catch (e) {
      return String(num);
    }
  }

  function formatTime(sec) {
    var t = Number(sec);
    if (!t || t <= 0) return "";
    var ms = t * 1000;
    var diff = Date.now() - ms;
    var min = 60 * 1000;
    var hour = 60 * min;
    var day = 24 * hour;
    if (diff < min) return "刚刚";
    if (diff < hour) return Math.floor(diff / min) + " 分钟前";
    if (diff < day) return Math.floor(diff / hour) + " 小时前";
    if (diff < 30 * day) return Math.floor(diff / day) + " 天前";
    var d = new Date(ms);
    var pad = function (x) {
      return x < 10 ? "0" + x : "" + x;
    };
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  // 从条目 URL 解析 BV 号或 av 号；解析不到返回 null。
  function parseBili(url) {
    if (!url) return null;
    var s = String(url);
    var bv = s.match(/BV[0-9A-Za-z]{10}/);
    var av = s.match(/\/av(\d+)/i) || s.match(/[?&]aid=(\d+)/);
    var out = { bvid: bv ? bv[0] : "", aid: av ? av[1] : "" };
    if (!out.bvid && !out.aid) return null;
    return out;
  }

  function getJSON(url, opts) {
    return krss.net.get(url, opts || {}).then(function (res) {
      if (!res || res.status < 200 || res.status >= 300) {
        throw new Error("http " + (res && res.status));
      }
      try {
        return JSON.parse(res.body);
      } catch (e) {
        throw new Error("bad json");
      }
    });
  }

  function renderSkeleton() {
    clear(listEl);
    clear(footerEl);
    statusEl.textContent = "评论加载中…";
    setState("loading");
    for (var i = 0; i < 5; i++) {
      var li = make("li", "kc-item kc-skeleton");
      li.appendChild(make("div", "kc-avatar kc-sk-block"));
      var body = make("div", "kc-body");
      body.appendChild(make("div", "kc-sk-line kc-sk-40"));
      body.appendChild(make("div", "kc-sk-line kc-sk-90"));
      body.appendChild(make("div", "kc-sk-line kc-sk-70"));
      li.appendChild(body);
      listEl.appendChild(li);
    }
  }

  function makeLink(url, text) {
    var a = make("a", "kc-link", text);
    a.href = url || "#";
    // 沙箱没有 allow-popups，target=_blank 会被浏览器拦；改由宿主代开新标签页。
    a.addEventListener("click", function (ev) {
      ev.preventDefault();
      if (url && window.krss && window.krss.openExternal) {
        window.krss.openExternal(url);
      }
    });
    return a;
  }

  function renderFallback(url) {
    clear(listEl);
    clear(footerEl);
    setState("error");
    statusEl.textContent = "暂时取不到评论";
    var wrap = make("div", "kc-fallback");
    wrap.appendChild(make("span", null, "可以前往原站查看完整评论。"));
    wrap.appendChild(makeLink(url, "去原站查看"));
    listEl.appendChild(wrap);
  }

  function renderItem(r) {
    var member = r.member || {};
    var li = make("li", "kc-item");

    var avatar = make("img", "kc-avatar");
    avatar.alt = "";
    avatar.loading = "lazy";
    avatar.referrerPolicy = "no-referrer";
    if (member.avatar) {
      avatar.src = member.avatar;
    } else {
      avatar.classList.add("kc-avatar-empty");
    }
    avatar.addEventListener("error", function () {
      avatar.classList.add("kc-avatar-empty");
      avatar.removeAttribute("src");
    });

    var body = make("div", "kc-body");

    var head = make("div", "kc-head");
    head.appendChild(make("span", "kc-name", member.uname || "匿名用户"));
    var meta = make("span", "kc-meta");
    var t = formatTime(r.ctime);
    if (t) meta.appendChild(make("span", "kc-time", t));
    var like = Number(r.like) || 0;
    if (like > 0) meta.appendChild(make("span", "kc-like", "赞 " + formatCount(like)));
    head.appendChild(meta);
    body.appendChild(head);

    var content = make("div", "kc-content");
    var msg = r.content && r.content.message ? String(r.content.message) : "";
    content.textContent = msg;
    body.appendChild(content);

    li.appendChild(avatar);
    li.appendChild(body);
    return li;
  }

  function renderList(replies, total, url) {
    clear(listEl);
    clear(footerEl);
    setState("ready");
    statusEl.textContent = total > 0 ? "评论 · " + formatCount(total) : "评论";

    if (!replies || replies.length === 0) {
      var empty = make("div", "kc-empty", "还没有评论，去原站抢个沙发吧。");
      listEl.appendChild(empty);
    } else {
      replies.forEach(function (r) {
        listEl.appendChild(renderItem(r));
      });
    }

    if (url) footerEl.appendChild(makeLink(url, "去 B 站查看全部评论"));
  }

  function load(url) {
    renderSkeleton();
    var ids = parseBili(url);
    if (!ids) {
      renderFallback(url);
      return;
    }

    var aidPromise;
    if (ids.aid) {
      aidPromise = Promise.resolve(ids.aid);
    } else {
      aidPromise = getJSON(
        "https://api.bilibili.com/x/web-interface/view?bvid=" + encodeURIComponent(ids.bvid),
        { headers: BILI_HEADERS }
      ).then(function (view) {
        if (!view || view.code !== 0 || !view.data || !view.data.aid) {
          throw new Error("view failed");
        }
        return view.data.aid;
      });
    }

    aidPromise
      .then(function (aid) {
        return getJSON(
          "https://api.bilibili.com/x/v2/reply?type=1&oid=" +
            encodeURIComponent(aid) +
            "&sort=2&ps=20&pn=1",
          { headers: BILI_HEADERS }
        );
      })
      .then(function (rep) {
        if (!rep || rep.code !== 0 || !rep.data) throw new Error("reply failed");
        var replies = Array.isArray(rep.data.replies) ? rep.data.replies : [];
        var total =
          rep.data.page && typeof rep.data.page.count === "number"
            ? rep.data.page.count
            : replies.length;
        renderList(replies, total, url);
      })
      .catch(function () {
        renderFallback(url);
      });
  }

  function boot() {
    if (!krss || typeof krss.net !== "object") {
      // 没有 SDK（非沙箱直开）：给兜底，避免白屏。
      renderFallback("");
      return;
    }
    try {
      krss.ready();
    } catch (e) {
      /* 忽略：握手失败不影响渲染 */
    }
    if (typeof krss.onInit === "function") {
      krss.onInit(function (p) {
        p = p || {};
        locale = p.locale || "zh";
        applyTheme(p.theme);
        var url = p.entry && p.entry.url ? String(p.entry.url) : "";
        load(url);
      });
    } else {
      renderFallback("");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
