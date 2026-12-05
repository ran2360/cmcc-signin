/*
 * y18.js v18 —— 移动签到 · Loon 单文件版
 *
 * 社区那条老接口已经死了（实测 wx.10086.cn/website/taskCenter/* 返回「升级公告」403）。
 * 所以只能抓 App 自己的请求。v15 干三件事：
 *
 *   1) 导出开关：Safari 打开 http://client.app.coc.10086.cn/ydsign-dump
 *      把已记录的全部请求【连 body 一起】吐出来，分批发
 *   2) 移动域名 + 带 body 的请求，立刻推（签到动作一定带 body）
 *   3) 版本号写在每条消息开头，一眼看出跑的是哪版
 */

const VER = "v18";

const KEY = "ydsign_items";
const REPORTED = "ydsign_reported";
const CNT = "ydsign_cnt";

const WECOM = "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=b40ee5ed-faaa-44e4-8778-5965c8bcc430";
const NTFY = "https://ntfy.sh/ydsign-ran2360-x7k2";
const MIRROR2 = "https://webhook.site/e9adaa67-25e9-40d2-b7e3-2475c95f7857";

const MAX_ITEMS = 80;

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp", ".apk"];
const SKIP = ["webhook.site", "qyapi.weixin.qq.com", "ghfast.top",
              "raw.githubusercontent.com", "github.com"];

const HOST_HINTS = ["10086.cn", "139.com", "cmcc.cn", "chinamobile.com", "12580.cn"];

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
    url: NTFY,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: body
  }, function () {});
  // 备用通道：新 token，避开旧 token 的 429
  $httpClient.post({
    url: MIRROR2,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "ydsign", text: body, ts: Date.now() })
  }, function () {});
}

function dumpAll() {
  const items = load(KEY, []);
  if (!items.length) { wx("【导出】记录是空的"); return; }

  // 每 6 条一条消息，最多发 7 条（42 个请求）
  const CHUNK = 6;
  let sent = 0;
  for (let i = 0; i < items.length && sent < 7; i += CHUNK) {
    const part = items.slice(i, i + CHUNK).map(function (it, k) {
      const no = i + k + 1;
      let line = no + ". " + (it.method === "GET" ? "G " : "P ") +
                 hostOf(it.url) + pathOf(it.url);
      if (it.body) line += "\n   B: " + String(it.body).replace(/\s+/g, " ").slice(0, 110);
      return line;
    });
    wx("【导出】共 " + items.length + " 条，第 " + (sent + 1) + " 批\n\n" + part.join("\n"));
    sent++;
  }
}

// ------------------------------------------------------------------ //
// 请求侧
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const method = ($request.method || "GET").toUpperCase();
  const headers = $request.headers || {};
  const host = hostOf(url);
  const body = $request.body || "";

  if (url.indexOf("ydsign-dump") >= 0) {
    dumpAll();
    $done({});
  }
  else if (isSkip(url) || isStatic(url)) {
    $done({});
  }
  else {
    const key = method + " " + url.split("?")[0];
    const items = load(KEY, []);
    const idx = items.findIndex(function (it) { return it.key === key; });
    const rec = { key: key, url: url, method: method, headers: headers,
                  body: body, ts: Date.now() };
    if (idx >= 0) items[idx] = rec; else items.push(rec);
    save(KEY, items.slice(-MAX_ITEMS));

    const reported = load(REPORTED, []);

    // 移动域名 + 带 body → 立刻推，签到动作一定在这个集合里
    if (isMobileHost(host) && body && reported.indexOf(key) < 0) {
      wx("【移动·带body】\n" + (method === "GET" ? "G " : "P ") + host + pathOf(url) +
         "\n\nB: " + String(body).replace(/\s+/g, " ").slice(0, 400));
      save(REPORTED, reported.concat([key]).slice(-300));
    } else if (reported.indexOf(key) < 0) {
      const cnt = (parseInt($persistentStore.read(CNT), 10) || 0) + 1;
      save(CNT, cnt);
      if (cnt >= 10) {
        const fresh = items.filter(function (it) { return reported.indexOf(it.key) < 0; });
        if (fresh.length >= 10) {
          wx("【流量清单】\n" + fresh.slice(-12).map(function (it) {
            return (it.method === "GET" ? "G " : "P ") + hostOf(it.url) + pathOf(it.url);
          }).join("\n"));
          save(REPORTED, reported.concat(fresh.map(function (it) { return it.key; })).slice(-300));
          save(CNT, 0);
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
    if (/签到成功|已签到|signDays|恭喜获得|领取成功/.test(t) && t.length < 4000) {
      wx("【疑似签到返回】\n" + url.split("?")[0] + "\n" + t.replace(/\s+/g, " ").slice(0, 300));
    }
    $done({});
  }
}

// ------------------------------------------------------------------ //
// 每天 8:07
// ------------------------------------------------------------------ //
else if (typeof $request === "undefined") {
  const c = load("ydsign_confirmed", []);
  const items = load(KEY, []);
  const map = {};
  items.forEach(function (it) { map[it.key] = it; });
  const targets = c.map(function (k) { return map[k]; }).filter(Boolean);

  if (!targets.length) {
    wx("【移动签到】还没有确认过的签到请求\n正常签一次到，我抓到就自动接管。");
    $done({});
  } else {
    const lines = [];
    let ok = 0, i = 0;
    function next() {
      if (i >= targets.length) {
        wx("【移动签到】" + ok + "/" + targets.length + "\n" + lines.join("\n"));
        $done({});
        return;
      }
      const it = targets[i++];
      const opt = { url: it.url, headers: it.headers || {},
                    body: it.body || undefined, timeout: 20 };
      const cb = function (err, resp, data) {
        const t = String(data || "");
        let v;
        if (err) v = "网络错误";
        else if (/成功|"code"\s*:\s*"?0"?|rtnCode"\s*:\s*"0"/.test(t)) { v = "成功"; ok++; }
        else if (/已签到|重复|1001|-9999/.test(t)) { v = "今天已签过"; ok++; }
        else v = "返回 " + t.slice(0, 40);
        lines.push(pathOf(it.url) + " → " + v);
        next();
      };
      if (it.method === "GET") $httpClient.get(opt, cb); else $httpClient.post(opt, cb);
    }
    next();
  }
}

else {
  $done({});
}
