/*
 * ydsign.js v6 —— 移动签到 · Loon 单文件版
 *
 *   请求侧：移动域名下所有非静态请求，静默记录；新接口攒够 12 条打包推一次微信
 *   响应侧：返回里有签到/奖励语义 → 标记「已确认」并单独推一条
 *   每天 8:07：只回放「已确认」的接口
 *
 * 插件不用改（还是那个地址、那个 cron）。
 */

const KEY = "ydsign_items";
const CONFIRMED = "ydsign_confirmed";
const UNREP = "ydsign_unreported";
const WECOM = "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=b40ee5ed-faaa-44e4-8778-5965c8bcc430";

const MAX_ITEMS = 60;
const BATCH = 12;

const HOST_HINTS = ["10086.cn", "139.com", "cmcc.cn", "chinamobile.com", "12580.cn"];

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp", ".apk"];

const STRONG = ["签到成功", "已签到", "signDays", "签到有礼", "领取成功",
                "获得奖励", "签到得", "今日已签", "签到奖励"];
const MID = ["获得", "恭喜", "奖励", "领取", "integral", "coin", "award", "prize",
             "reward", "coupon"];

function load(k, d) {
  try { const r = $persistentStore.read(k); return r ? JSON.parse(r) : d; }
  catch (e) { return d; }
}
function save(k, v) { $persistentStore.write(JSON.stringify(v), k); }

function isStatic(u) {
  const p = u.split("?")[0].toLowerCase();
  return STATIC.some(function (e) { return p.endsWith(e); });
}
function isMobile(url) {
  const low = url.toLowerCase();
  return HOST_HINTS.some(function (h) { return low.indexOf(h) >= 0; });
}
function hostOf(url) {
  const m = /^https?:\/\/([^\/]+)/i.exec(url);
  return m ? m[1] : "";
}
function pathOf(url) {
  const m = /^https?:\/\/[^\/]+(\/[^?]*)/i.exec(url);
  return m ? m[1] : "/";
}
function score(body) {
  if (!body) return 0;
  const t = String(body).slice(0, 20000);
  let s = 0;
  for (const w of STRONG) if (t.indexOf(w) >= 0) s += 3;
  for (const w of MID) if (t.indexOf(w) >= 0) s += 1;
  return s;
}
function wx(text) {
  if (!WECOM) return;
  $httpClient.post({
    url: WECOM,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ msgtype: "text", text: { content: String(text).slice(0, 1900) } })
  }, function () {});
}

function flushUnreported() {
  const u = load(UNREP, []);
  if (!u.length) return;
  const items = load(KEY, []);
  const map = {};
  items.forEach(function (it) { map[it.key] = it; });

  const lines = u.map(function (k) {
    const it = map[k];
    if (!it) return k;
    return (it.method === "GET" ? "G " : "P ") + hostOf(it.url) + pathOf(it.url);
  });
  wx("【流量清单】共 " + u.length + " 条\n\n" + lines.join("\n") +
     "\n\n（这些只是记录；出现 ✅ 才是确认的签到接口）");
  save(UNREP, []);
}

// ------------------------------------------------------------------ //
// 请求侧
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const method = ($request.method || "GET").toUpperCase();

  if (!isMobile(url) || isStatic(url)) {
    $done({});
  } else {
    const key = method + " " + url.split("?")[0];
    const items = load(KEY, []);
    const idx = items.findIndex(function (it) { return it.key === key; });

    const rec = {
      key: key, url: url, method: method,
      headers: $request.headers || {}, body: $request.body || "", ts: Date.now()
    };
    if (idx >= 0) items[idx] = rec; else items.push(rec);
    save(KEY, items.slice(-MAX_ITEMS));

    if (idx < 0) {
      const u = load(UNREP, []);
      if (u.indexOf(key) < 0) u.push(key);
      if (u.length >= BATCH) {
        save(UNREP, u);
        flushUnreported();
      } else {
        save(UNREP, u);
      }
    }
    $done({});
  }
}

// ------------------------------------------------------------------ //
// 响应侧：只认「签到/奖励」语义
// ------------------------------------------------------------------ //
else if (typeof $response !== "undefined") {
  const url = ($request && $request.url) || "";
  if (!isMobile(url) || isStatic(url)) {
    $done({});
  } else {
    const s = score($response.body);
    if (s < 3) {
      $done({});
    } else {
      const key = (($request && $request.method) || "GET").toUpperCase() + " " + url.split("?")[0];
      const c = load(CONFIRMED, []);
      if (c.indexOf(key) >= 0) {
        $done({});
      } else {
        c.push(key);
        save(CONFIRMED, c.slice(-15));
        wx("【✅ 确认签到接口】\n" + key +
           "\n\n返回片段：" + String($response.body).replace(/\s+/g, " ").slice(0, 140));
        $done({});
      }
    }
  }
}

// ------------------------------------------------------------------ //
// 每天 8:07
// ------------------------------------------------------------------ //
else if (typeof $request === "undefined") {
  flushUnreported();

  const c = load(CONFIRMED, []);
  const items = load(KEY, []);
  const map = {};
  items.forEach(function (it) { map[it.key] = it; });
  const targets = c.map(function (k) { return map[k]; }).filter(Boolean);

  if (!targets.length) {
    wx("【移动签到】还没有确认过的接口\n把上面那份流量清单发我，我挑出签到的那条");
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
      const opt = { url: it.url, headers: it.headers || {}, body: it.body || undefined, timeout: 20 };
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
