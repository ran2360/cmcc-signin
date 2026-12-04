/*
 * ydsign.js v5 —— 移动签到 · Loon 单文件版
 *
 *   请求侧：移动域名下所有非静态、非噪音的请求，静默记录；新接口推一条微信（不弹横幅）
 *   响应侧：返回里有签到/奖励语义 → 标记「已确认」
 *   每天 8:07：只回放「已确认」的接口
 *
 * 不刷屏、不漏、打开哪个活动就记哪个。
 */

const KEY = "ydsign_items";
const CONFIRMED = "ydsign_confirmed";
const PUSHED = "ydsign_pushed";
const DAY = "ydsign_day";
const WECOM = "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=b40ee5ed-faaa-44e4-8778-5965c8bcc430";

const MAX_ITEMS = 30;
const MAX_PUSH_PER_DAY = 15;
const HOST_HINTS = ["10086.cn", "139.com", "cmcc.cn", "chinamobile.com"];

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp"];

const BLACKLIST = ["refreshsession", "report", "gettoast", "getprov", "pushmessage",
                   "heartbeat", "collect", "track", "monitor", "getconfig", "getimg",
                   "version", "update", "upload", "download", "logout"];

const STRONG = ["签到成功", "已签到", "signDays", "签到有礼", "领取成功",
                "获得奖励", "签到得", "今日已签", "签到奖励"];
const MID = ["获得", "恭喜", "奖励", "领取", "integral", "coin", "award", "prize",
             "reward", "coupon", "流量", "话费", "积分"];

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
function isNoise(url) {
  const low = url.toLowerCase();
  return BLACKLIST.some(function (b) { return low.indexOf(b) >= 0; });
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

// ------------------------------------------------------------------ //
// 请求侧：全量静默记录，新接口推微信（不弹横幅）
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const method = ($request.method || "GET").toUpperCase();

  if (!isMobile(url) || isStatic(url) || isNoise(url)) {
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
      // 新接口：推微信，每天最多 15 条
      const today = new Date().toDateString();
      let pushed = load(PUSHED, []);
      if (($persistentStore.read(DAY) || "") !== today) {
        $persistentStore.write(today, DAY);
        pushed = [];
      }
      if (pushed.indexOf(key) < 0 && pushed.length < MAX_PUSH_PER_DAY) {
        pushed.push(key);
        save(PUSHED, pushed);
        wx("【新接口 " + pushed.length + "/" + MAX_PUSH_PER_DAY + "】\n" +
           method + " " + hostOf(url) + pathOf(url));
      }
    }
    $done({});
  }
}

// ------------------------------------------------------------------ //
// 响应侧：判定是否签到
// ------------------------------------------------------------------ //
else if (typeof $response !== "undefined") {
  const url = ($request && $request.url) || "";
  if (!isMobile(url) || isStatic(url) || isNoise(url)) {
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
           "\n\n返回片段：" + String($response.body).replace(/\s+/g, " ").slice(0, 120));
        $done({});
      }
    }
  }
}

// ------------------------------------------------------------------ //
// 每天 8:07：只回放确认过的
// ------------------------------------------------------------------ //
else if (typeof $request === "undefined") {
  const c = load(CONFIRMED, []);
  const items = load(KEY, []);
  const map = {};
  items.forEach(function (it) { map[it.key] = it; });
  const targets = c.map(function (k) { return map[k]; }).filter(Boolean);

  if (!targets.length) {
    wx("【移动签到】还没有确认过的接口\n打开 App 进签到页点一次，确认后才会自动签");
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
