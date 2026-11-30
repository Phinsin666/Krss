/* YouTube 评论面板。
 *
 * 沙箱 iframe 内运行：不能自带联网，出网走 krss.net（宿主代理，需 network 权限）。
 * 取数用无鉴权的 InnerTube 内部接口（WEB client）：
 *   POST youtubei/v1/next?key=<key>  body {context:{client:{clientName:"WEB",...}}, videoId}
 *     → 评论区 itemSectionRenderer 里的 continuationCommand.token + 首批 commentThreadRenderer
 *   POST 同一 next 接口  body {context, continuation:token} → 第一页评论
 * 结构随 YouTube 版本会变，这里全部防御式递归查找；任何一步失败都退化为「暂时取不到评论」+ 去原站。
 */
(function () {
  "use strict";

  var krss = window.krss;
  var appEl = document.getElementById("app");
  var statusEl = document.getElementById("status");
  var listEl = document.getElementById("list");
  var footerEl = document.getElementById("footer");

  // InnerTube 公共 key（WEB client 的公开 key，非用户凭据）。
  var INNERTUBE_KEY = "AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8&prettyPrint=false";
  var CLIENT_VERSION = "2.20240101.00.00";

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

  function clientContext() {
    return {
      client: {
        clientName: "WEB",
        clientVersion: CLIENT_VERSION,
        hl: locale === "en" ? "en" : "zh-CN",
        gl: "US",
      },
    };
  }

  function innertube(endpoint, payload) {
    var url =
      "https://www.youtube.com/youtubei/v1/" +
      endpoint +
      "?key=" +
      encodeURIComponent(INNERTUBE_KEY);
    return getJSON(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://www.youtube.com",
        referer: "https://www.youtube.com/",
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
      },
      body: JSON.stringify(payload),
    });
  }

  // 从条目 URL 解析 videoId（v= / youtu.be / shorts / embed / live）。
  function parseYouTubeId(url) {
    if (!url) return "";
    var s = String(url);
    var m;
    m = s.match(/[?&]v=([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    m = s.match(/youtu\.be\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    m = s.match(/\/shorts\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    m = s.match(/\/embed\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    m = s.match(/\/live\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    return "";
  }

  // 深度遍历每个对象（数组/对象都下钻），visit 收到每个非数组对象。
  function deepWalk(node, visit) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) deepWalk(node[i], visit);
      return;
    }
    visit(node);
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) deepWalk(node[keys[j]], visit);
  }

  function runsText(obj) {
    if (!obj) return "";
    if (typeof obj.simpleText === "string") return obj.simpleText;
    if (Array.isArray(obj.runs)) {
      return obj.runs
        .map(function (r) {
          return r && typeof r.text === "string" ? r.text : "";
        })
        .join("");
    }
    return "";
  }

  function pickThumb(thumb) {
    if (!thumb || !Array.isArray(thumb.thumbnails) || thumb.thumbnails.length === 0) {
      return "";
    }
    var arr = thumb.thumbnails;
    return arr[arr.length - 1].url || "";
  }

  // 评论区所在的 itemSectionRenderer（按 sectionIdentifier / targetId 含 comment 认）。
  function findCommentsSection(root) {
    var found = null;
    deepWalk(root, function (o) {
      if (found) return;
      if (o.itemSectionRenderer) {
        var isr = o.itemSectionRenderer;
        var sid = isr.sectionIdentifier || "";
        var tid = isr.targetId || "";
        if (sid.indexOf("comment") !== -1 || tid.indexOf("comment") !== -1) {
          found = isr;
        }
      }
    });
    return found;
  }

  function collectThreads(root, out) {
    deepWalk(root, function (o) {
      if (o.commentThreadRenderer) out.push(o.commentThreadRenderer);
    });
  }

  function findContinuationToken(root) {
    var token = "";
    deepWalk(root, function (o) {
      if (token) return;
      if (o.continuationItemRenderer) {
        var ce = o.continuationItemRenderer.continuationEndpoint;
        var cmd = ce && ce.continuationCommand;
        if (cmd && cmd.token) token = cmd.token;
      }
    });
    return token;
  }

  function findCountText(root) {
    var t = "";
    deepWalk(root, function (o) {
      if (t) return;
      if (o.commentsHeaderRenderer && o.commentsHeaderRenderer.countText) {
        t = runsText(o.commentsHeaderRenderer.countText);
      }
    });
    return t;
  }

  function normalizeComment(cr) {
    if (!cr) return null;
    var author = runsText(cr.authorText) || "匿名用户";
    return {
      id: cr.commentId || "",
      author: author,
      avatar: pickThumb(cr.authorThumbnail),
      text: runsText(cr.contentText),
      time: runsText(cr.publishedTimeText),
      like: runsText(cr.voteCount),
    };
  }

  function commentsFromThreads(threads) {
    var seen = {};
    var out = [];
    threads.forEach(function (t) {
      var cr = t && t.comment && t.comment.commentRenderer;
      var n = normalizeComment(cr);
      if (!n) return;
      var key = n.id || n.author + "|" + n.text;
      if (seen[key]) return;
      seen[key] = true;
      out.push(n);
    });
    return out;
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

  function renderItem(c) {
    var li = make("li", "kc-item");

    var avatar = make("img", "kc-avatar");
    avatar.alt = "";
    avatar.loading = "lazy";
    avatar.referrerPolicy = "no-referrer";
    if (c.avatar) {
      avatar.src = c.avatar;
    } else {
      avatar.classList.add("kc-avatar-empty");
    }
    avatar.addEventListener("error", function () {
      avatar.classList.add("kc-avatar-empty");
      avatar.removeAttribute("src");
    });

    var body = make("div", "kc-body");

    var head = make("div", "kc-head");
    head.appendChild(make("span", "kc-name", c.author));
    var meta = make("span", "kc-meta");
    if (c.time) meta.appendChild(make("span", "kc-time", c.time));
    if (c.like) meta.appendChild(make("span", "kc-like", "赞 " + c.like));
    head.appendChild(meta);
    body.appendChild(head);

    var content = make("div", "kc-content");
    content.textContent = c.text || "";
    body.appendChild(content);

    li.appendChild(avatar);
    li.appendChild(body);
    return li;
  }

  function renderList(comments, countText, url) {
    clear(listEl);
    clear(footerEl);
    setState("ready");
    statusEl.textContent = countText ? "评论 · " + countText : "评论";

    if (!comments || comments.length === 0) {
      listEl.appendChild(make("div", "kc-empty", "还没有评论，去原站抢个沙发吧。"));
    } else {
      comments.forEach(function (c) {
        listEl.appendChild(renderItem(c));
      });
    }
    if (url) footerEl.appendChild(makeLink(url, "去 YouTube 查看全部评论"));
  }

  function load(url) {
    renderSkeleton();
    var vid = parseYouTubeId(url);
    if (!vid) {
      renderFallback(url);
      return;
    }

    var firstThreads = [];
    var token = "";
    var countText = "";

    innertube("next", { context: clientContext(), videoId: vid })
      .then(function (data) {
        var section = findCommentsSection(data);
        if (section) {
          collectThreads(section, firstThreads);
          token = findContinuationToken(section);
        }
        countText = findCountText(data);
        if (!token) {
          return { threads: firstThreads, count: countText };
        }
        return innertube("next", { context: clientContext(), continuation: token }).then(function (page) {
          var threads = firstThreads.slice();
          collectThreads(page, threads);
          if (!countText) countText = findCountText(page);
          return { threads: threads, count: countText };
        });
      })
      .then(function (r) {
        var comments = commentsFromThreads(r.threads);
        if (comments.length === 0) {
          // 有评论 section 但解析不出（结构变化 / 评论区关闭）→ 退化为兜底，别假装成功。
          renderFallback(url);
          return;
        }
        renderList(comments, r.count, url);
      })
      .catch(function () {
        renderFallback(url);
      });
  }

  function boot() {
    if (!krss || typeof krss.net !== "object") {
      renderFallback("");
      return;
    }
    try {
      krss.ready();
    } catch (e) {
      /* 忽略 */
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
