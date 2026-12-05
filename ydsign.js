/*
 * ydsign.js v13 —— 移动签到 · Loon 单文件版
 *
 * v12 加了两件事：
 *   1) 导出开关：Safari 里打开 http://dump.ydsign 就把已记录的全部请求导出来
 *      （v11 的兜底要攒 5 条才推，你签到那一下可能还躺在缓冲区里没发出来）
 *   2) 移动域名 + 名字像签到的请求，立刻推，不等攒够
 *
 * 另外保留社区方案（chavyleung 10086）：抓 taskCenter/index 和 taskCenter/sign，
 * 每天 8:07 先刷新 d.sid 再签。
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

const VER = "v13";
const MAX_ITEMS = 80;

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp", ".apk"];
const SKIP = ["webhook.site", "qyapi.weixin.qq.com", "ghfast.top",
              "raw.githubusercontent.com", "github.com"];

const HOST_HINTS = ["10086.cn", "139.com", "cmcc.cn", "chinamobile.com", "12580.cn"];
const SIGNISH = /sign|checkin|签到|task|award|reward|lottery|act\//i;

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
function isMobileHost(h) {
  const low = String(h).toLowerCase();
  return HOST_HINTS.some(function (x) { return low.indexOf(x) >= 0; });
}
function hostOf(url) {
  const m = /^https?:\/\/([^\/]+)/i.exec(url);
  return m ? m[1] : "";
}
function pathOf(url) {
  const m = /^https?:\/\/[^\/]+(\/[^?]*)/i.exec(url);
  return m ? m[1] : "/";
}
function wx(text) {
  const body = ("[" + VER + "] " + String(text)).slice(0, 1900);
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
// 请求侧
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const method = ($request.method || "GET").toUpperCase();
  const headers = $request.headers || {};
  const host = hostOf(url);

  // 导出开关：Safari 打开 http://dump.ydsign 就吐出全部记录
  if (host.indexOf("dump.ydsign") >= 0) {
    const items = load(KEY, []);
    const lines = items.slice(-40).map(function (it) {
      return (it.method === "GET" ? "G " : "P ") + hostOf(it.url) + pathOf(it.url);
    });
    wx("【导出】共 " + items.length + " 条\n\n" + (lines.join("\n") || "（空的）"));
    $done({});
  }
  else if (isSkip(url) || isStatic(url)) {
    $done({});
  }
  else {
    // 1) 社区方案：刷新链接
    if (url.indexOf("website/taskCenter/index") >= 0) {
      save(TOKEN_URL, url);
      save(TOKEN_HDR, JSON.stringify(headers));
      wx("【抓到刷新链接】✅\n" + url.split("?")[0] + "\n\n还差签到那条");
    }
    // 2) 社区方案：签到链接
    else if (url.indexOf("website/taskCenter/sign") >= 0) {
      save(SIGN_URL, url);
      save(SIGN_HDR, JSON.stringify(headers));
      wx("【抓到签到链接】✅\n" + url.split("?")[0] + "\n\n两条都齐了，明天 8:07 自动签");
    }
    // 3) 其他：记录下来
    else {
      const key = method + " " + url.split("?")[0];
      const items = load(KEY, []);
      const idx = items.findIndex(function (it) { return it.key === key; });
      const rec = { key: key, url: url, method: method, headers: headers,
                    body: $request.body || "", ts: Date.now() };
      if (idx >= 0) items[idx] = rec; else items.push(rec);
      save(KEY, items.slice(-MAX_ITEMS));

      const reported = load(REPORTED, []);
      const hot = isMobileHost(host) && SIGNISH.test(url);

      if (hot && reported.indexOf(key) < 0) {
        wx("【移动·疑似签到】\n" + (method === "GET" ? "G " : "P ") + host + pathOf(url) +
           (rec.body ? "\nbody: " + String(rec.body).slice(0, 200) : ""));
        save(REPORTED, reported.concat([key]).slice(-300));
      } else {
        const cnt = (parseInt($persistentStore.read(CNT), 10) || 0) + 1;
        save(CNT, cnt);
        if (cnt >= 8) {
          const fresh = items.filter(function (it) { return reported.indexOf(it.key) < 0; });
          if (fresh.length >= 8) {
            wx("【流量清单】本批 " + fresh.length + " 条\n" +
               fresh.slice(-12).map(function (it) {
                 return (it.method === "GET" ? "G " : "P ") + hostOf(it.url) + pathOf(it.url);
               }).join("\n"));
            save(REPORTED, reported.concat(fresh.map(function (it) { return it.key; })).slice(-300));
            save(CNT, 0);
          }
        }
      }
    }
    $done({});
  }
}

// ------------------------------------------------------------------ //
// 响应侧
// ------------------------------------------------------------------ //
else if (typeof $response !== "undefined") {
  const url = ($request && $request.url) || "";
  if (isSkip(url) || isStatic(url)) {
    $done({});
  } else {
    const t = String($response.body || "");
    if (url.indexOf("taskCenter/sign") >= 0) {
      wx("【签到返回】\n" + t.replace(/\s+/g, " ").slice(0, 300));
    } else if (/签到成功|已签到|signDays|rtnCode|恭喜获得/.test(t) && t.length < 4000) {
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
       "刷新链接: " + (tokenUrl ? "有" : "缺") + "  签到链接: " + (signUrl ? "有" : "缺") +
       "\n\n去 App 里进一次签到页，点一下签到。");
    $done({});
  } else {
    const tokenHdr = JSON.parse($persistentStore.read(TOKEN_HDR) || "{}");
    const signHdr = JSON.parse($persistentStore.read(SIGN_HDR) || "{}");

    $httpClient.get({ url: tokenUrl, headers: tokenHdr, timeout: 20 }, function (e1, r1, d1) {
      let newSid = "";
      try {
        const sc = r1 && r1.headers && (r1.headers["Set-Cookie"] || r1.headers["set-cookie"]);
        const raw = Array.isArray(sc) ? sc.join(";") : String(sc || "");
        const m = /d\.sid=([^;,\s]+)/.exec(raw);
        if (m) newSid = m[0];
      } catch (e) {}

      if (newSid) {
        for (const k in signHdr) {
          if (k.toLowerCase() === "cookie") {
            let c = String(signHdr[k]);
            if (/d\.sid=[^;]*/.test(c)) c = c.replace(/d\.sid=[^;]*/, newSid);
            else c = newSid + "; " + c;
            signHdr[k] = c;
          }
        }
      }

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
        wx("【移动签到】" + line + (newSid ? "\n（已刷新 d.sid）" : "\n（没拿到新 d.sid）"));
        $done({});
      });
    });
  }
}

else {
  $done({});
}
