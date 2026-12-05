/*
 * y20.js —— 移动签到 · Loon 单文件版
 *
 * 实测结论：App 的请求体和响应体都是加密的（base64，请求 300 字节 / 响应 375 字节，
 * 长度都不是 16 的倍数，像是 AES-GCM 带 IV+tag 的结构）。
 * 解密要拿到会话密钥，成本太高。但回放不需要解密——把原样的密文再发一次就行。
 *
 * 所以 v20 的逻辑：
 *   1) 自动认出「签到动作」：移动域名 + POST + 带 body + 路径像 sign/award/receive/draw
 *      并且不像 config/query/list/get —— 登记为目标
 *   2) Cookie 保鲜罐：每台移动主机的 Cookie 存最新的一份
 *   3) 每天 8:07 把登记的目标原样重放，用最新 Cookie
 *   4) 结果推企业微信
 */

const VER = "v20";

const KEY = "ydsign_items";
const TARGETS = "ydsign_targets";
const JAR = "ydsign_cookies";
const REPORTED = "ydsign_reported";
const CNT = "ydsign_cnt";

const WECOM = "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=b40ee5ed-faaa-44e4-8778-5965c8bcc430";
const LAN = "http://192.168.0.51:8899/log";

const MAX_ITEMS = 100;

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp", ".apk"];
const SKIP = ["qyapi.weixin.qq.com", "ghfast.top", "raw.githubusercontent.com",
              "github.com", "192.168.0.51"];

const HOST_HINTS = ["10086.cn", "139.com", "cmcc.cn", "chinamobile.com", "12580.cn"];

const IS_ACTION = /(sign|签到|award|receive|draw|lottery|prize|reward|checkin)/i;
const IS_QUERY = /(config|query|list|get|info|init|page|nav|version|switch|toast)/i;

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
function cookieOf(h) {
  if (!h) return "";
  for (const k in h) if (k.toLowerCase() === "cookie") return h[k];
  return "";
}
function wx(text) {
  const body = ("[" + VER + "] " + String(text)).slice(0, 1900);
  $httpClient.post({
    url: WECOM,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ msgtype: "text", text: { content: body } })
  }, function () {});
  $httpClient.post({
    url: LAN,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: body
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
  const path = pathOf(url);
  const body = $request.body || "";

  if (isSkip(url) || isStatic(url)) {
    $done({});
  } else {
    const key = method + " " + url.split("?")[0];

    // 1) 记录
    const items = load(KEY, []);
    const idx = items.findIndex(function (it) { return it.key === key; });
    const rec = { key: key, url: url, method: method, headers: headers,
                  body: body, ts: Date.now() };
    if (idx >= 0) items[idx] = rec; else items.push(rec);
    save(KEY, items.slice(-MAX_ITEMS));

    // 2) Cookie 保鲜罐
    if (isMobileHost(host)) {
      const ck = cookieOf(headers);
      if (ck) {
        const jar = load(JAR, {});
        jar[host] = { cookie: ck, ts: Date.now() };
        save(JAR, jar);
      }
    }

    // 3) 认签到动作
    if (isMobileHost(host) && body && IS_ACTION.test(path) && !IS_QUERY.test(path)) {
      const t = load(TARGETS, []);
      if (t.indexOf(key) < 0) {
        t.push(key);
        save(TARGETS, t.slice(-6));
        wx("【已登记签到目标】\n" + key +
           "\n\nbody 长度 " + body.length + "，Cookie " +
           (cookieOf(headers) ? "有" : "无") +
           "\n\n明天 8:07 自动重放。");
      }
    }
    $done({});
  }
}

// ------------------------------------------------------------------ //
// 响应侧：只记签到相关的返回，帮助判断
// ------------------------------------------------------------------ //
else if (typeof $response !== "undefined") {
  const url = ($request && $request.url) || "";
  if (isSkip(url) || isStatic(url)) {
    $done({});
  } else {
    const path = pathOf(url);
    if (IS_ACTION.test(path) && !IS_QUERY.test(path)) {
      const k = "resp " + url.split("?")[0];
      const seen = load("ydsign_respseen", []);
      if (seen.indexOf(k) < 0) {
        seen.push(k);
        save("ydsign_respseen", seen.slice(-30));
        wx("【动作返回】\n" + path + "\n" +
           String($response.body || "").slice(0, 260));
      }
    }
    $done({});
  }
}

// ------------------------------------------------------------------ //
// 每天 8:07 重放
// ------------------------------------------------------------------ //
else if (typeof $request === "undefined") {
  const targets = load(TARGETS, []);
  const items = load(KEY, []);
  const jar = load(JAR, {});
  const map = {};
  items.forEach(function (it) { map[it.key] = it; });

  if (!targets.length) {
    wx("【移动签到】还没有登记到签到动作\n明天正常签一次到，我自动记下来。");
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
      const it = map[targets[i++]];
      if (!it) { lines.push("目标丢失"); next(); return; }

      const host = hostOf(it.url);
      const hdrs = Object.assign({}, it.headers || {});
      const fresh = jar[host];
      if (fresh && fresh.cookie) {
        for (const k in hdrs) if (k.toLowerCase() === "cookie") delete hdrs[k];
        hdrs["Cookie"] = fresh.cookie;
      }

      const opt = { url: it.url, headers: hdrs, body: it.body || undefined, timeout: 25 };
      const cb = function (err, resp, data) {
        const t = String(data || "");
        let v;
        if (err) v = "网络错误";
        else if (t.length === 0) v = "空返回";
        else v = "返回 " + t.length + " 字节（加密，看不出内容）";
        lines.push(pathOf(it.url) + " → " + v);
        if (!err) ok++;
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
