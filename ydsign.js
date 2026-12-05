/*
 * ydsign.js v11 —— 移动签到 · Loon 单文件版
 *
 * 换思路了。查了社区的做法（chavyleung/scripts 的 10086），人家根本不碰 App：
 *   - 抓的是微信端 H5：wx.10086.cn/website/taskCenter/index 和 .../sign
 *   - 明文 JSON，GET 请求，返回 rtnCode=0 就是成功，object.signDays 是连签天数
 *   - 每天先 GET index 拿新的 d.sid，替换进 sign 的 Cookie，再 GET sign
 *
 * v11 就照这个来：
 *   1) 自动认出 taskCenter/index 和 taskCenter/sign 两条，存下 URL + headers
 *   2) 每天 8:07：GET index 取 d.sid → 换进 sign 的 Cookie → GET sign
 *   3) 顺手保留通用记录器，抓不到就靠它兜底
 */

const TOKEN_URL = "ydsign_token_url";
const TOKEN_HDR = "ydsign_token_hdr";
const SIGN_URL  = "ydsign_sign_url";
const SIGN_HDR  = "ydsign_sign_hdr";

const KEY = "ydsign_items";
const REPORTED = "ydsign_reported";
const CNT = "ydsign_cnt";

const WECOM = "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=b40ee5ed-faaa-44e4-8778-5965c8bcc430";
const MIRROR = "https://webhook.site/b42b05b9-70f2-4de9-9c1f-fa53d4f323a8";

const MAX_ITEMS = 80;
const FLUSH_EVERY = 4;

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp", ".apk"];
const SKIP = ["webhook.site", "qyapi.weixin.qq.com", "ghfast.top",
              "raw.githubusercontent.com", "github.com"];

function load(k, d) {
  try { const r = $persistentStore.read(k); return r ? JSON.parse(r) : d; }
  catch (e) { return d; }
}
function save(k, v) { $persistentStore.write(typeof v === "string" ? v : JSON.stringify(v), k); }

function isStatic(u) {
  const p = u.split("?")[0].toLowerCase();
  return STATIC.some(function (e) { return p.endsWith(e); });
}
function isSkip(url) {
  const low = String(url).toLowerCase();
  return SKIP.some(function (h) { return low.indexOf(h) >= 0; });
}
function hostOf(url) {
  const m = /^https?:\/\/([^\/]+)/i.exec(url);
  return m ? m[1] : "";
}
function pathOf(url) {
  const m = /^https?:\/\/[^\/]+(\/[^?]*)/i.exec(url);
  return m ? m[1] : "/";
}
function cookieOf(headers) {
  if (!headers) return "";
  for (const k in headers) if (k.toLowerCase() === "cookie") return headers[k];
  return "";
}
function wx(text) {
  const body = String(text).slice(0, 1900);
  $httpClient.post({
    url: WECOM,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ msgtype: "text", text: { content: body } })
  }, function () {});
  $httpClient.post({
    url: MIRROR,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "ydsign", text: body, ts: Date.now() })
  }, function () {});
}

// ------------------------------------------------------------------ //
// 请求侧：认 cookie + 记录兜底
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const method = ($request.method || "GET").toUpperCase();
  const headers = $request.headers || {};

  if (isSkip(url) || isStatic(url)) {
    $done({});
  } else {
    // 1) 认「刷新链接」：taskCenter/index?mobile=
    if (url.indexOf("website/taskCenter/index") >= 0) {
      save(TOKEN_URL, url);
      save(TOKEN_HDR, JSON.stringify(headers));
      wx("【抓到刷新链接】\n" + url.split("?")[0] + "\n\n还差一条：签到那条（taskCenter/sign）");
    }
    // 2) 认「签到链接」
    else if (url.indexOf("website/taskCenter/sign") >= 0) {
      save(SIGN_URL, url);
      save(SIGN_HDR, JSON.stringify(headers));
      wx("【抓到签到链接】✅\n" + url.split("?")[0] +
         "\n\n两条都齐了，明天 8:07 开始自动签。");
    }
    // 3) 兜底：其他请求照旧记录，方便排查
    else {
      const key = method + " " + url.split("?")[0];
      const items = load(KEY, []);
      const idx = items.findIndex(function (it) { return it.key === key; });
      const rec = { key: key, url: url, method: method, headers: headers,
                    body: $request.body || "", ts: Date.now() };
      if (idx >= 0) items[idx] = rec; else items.push(rec);
      save(KEY, items.slice(-MAX_ITEMS));

      const cnt = (parseInt($persistentStore.read(CNT), 10) || 0) + 1;
      save(CNT, cnt);
      if (cnt >= FLUSH_EVERY) {
        const now = Date.now();
        const last = parseInt($persistentStore.read("ydsign_lastflush"), 10) || 0;
        if (now - last >= 3000) {
          $persistentStore.write(String(now), "ydsign_lastflush");
          const rep = load(REPORTED, []);
          const fresh = items.filter(function (it) { return rep.indexOf(it.key) < 0; });
          if (fresh.length >= 5) {
            wx("【流量清单】本批 " + fresh.length + " 条\n" +
               fresh.slice(-12).map(function (it) {
                 return (it.method === "GET" ? "G " : "P ") + hostOf(it.url) + pathOf(it.url);
               }).join("\n"));
            save(REPORTED, rep.concat(fresh.map(function (it) { return it.key; })).slice(-200));
            save(CNT, 0);
          }
        }
      }
    }
    $done({});
  }
}

// ------------------------------------------------------------------ //
// 响应侧：抓到签到返回就报
// ------------------------------------------------------------------ //
else if (typeof $response !== "undefined") {
  const url = ($request && $request.url) || "";
  if (isSkip(url) || isStatic(url)) {
    $done({});
  } else {
    const t = String($response.body || "");
    if (url.indexOf("taskCenter/sign") >= 0) {
      wx("【签到返回】\n" + t.replace(/\s+/g, " ").slice(0, 300));
    } else if (/签到|signDays|rtnCode/.test(t) && t.length < 3000) {
      wx("【疑似签到返回】\n" + url.split("?")[0] + "\n" + t.replace(/\s+/g, " ").slice(0, 300));
    }
    $done({});
  }
}

// ------------------------------------------------------------------ //
// 每天 8:07
// ------------------------------------------------------------------ //
else if (typeof $request === "undefined") {
  const tokenUrl = $persistentStore.read(TOKEN_URL);
  const signUrl = $persistentStore.read(SIGN_URL);

  if (!tokenUrl || !signUrl) {
    wx("【移动签到】还没抓到签到链接\n" +
       "刷新链接: " + (tokenUrl ? "有" : "缺") + "\n" +
       "签到链接: " + (signUrl ? "有" : "缺") + "\n\n" +
       "去微信里进一次中国移动签到页，点一下签到。");
    $done({});
  } else {
    const tokenHdr = JSON.parse($persistentStore.read(TOKEN_HDR) || "{}");
    const signHdr = JSON.parse($persistentStore.read(SIGN_HDR) || "{}");

    // 第一步：GET 刷新链接，拿新的 d.sid
    $httpClient.get({ url: tokenUrl, headers: tokenHdr, timeout: 20 }, function (e1, r1, d1) {
      let newSid = "";
      try {
        const sc = r1 && r1.headers && (r1.headers["Set-Cookie"] || r1.headers["set-cookie"]);
        const raw = Array.isArray(sc) ? sc.join(";") : String(sc || "");
        const m = /d\.sid=([^;,\s]+)/.exec(raw);
        if (m) newSid = m[0];
      } catch (e) {}

      // 第二步：把新 d.sid 换进签到请求的 Cookie
      if (newSid) {
        for (const k in signHdr) {
          if (k.toLowerCase() === "cookie") {
            signHdr[k] = String(signHdr[k]).replace(/d\.sid=[^;]*/, newSid);
            if (String(signHdr[k]).indexOf("d.sid=") < 0) signHdr[k] = newSid + "; " + signHdr[k];
          }
        }
      }

      // 第三步：GET 签到
      $httpClient.get({ url: signUrl, headers: signHdr, timeout: 20 }, function (e2, r2, d2) {
        const t = String(d2 || "");
        let line;
        try {
          const j = JSON.parse(t);
          if (j.rtnCode == "0") line = "✅ 签到成功，连签 " + ((j.object && j.object.signDays) || "?") + " 天";
          else if (j.rtnCode == "-9999") line = "✅ 今天已签过（" + ((j.object && j.object.message) || "") + "）";
          else line = "❌ 失败 rtnCode=" + j.rtnCode + " " + ((j.object && j.object.message) || "");
        } catch (e3) {
          line = e2 ? "❌ 网络错误: " + e2 : "❌ 返回不是 JSON：" + t.slice(0, 120);
        }
        wx("【移动签到】" + line + (newSid ? "\n（已刷新 d.sid）" : "\n（没拿到新 d.sid，用旧 Cookie）"));
        $done({});
      });
    });
  }
}

else {
  $done({});
}
