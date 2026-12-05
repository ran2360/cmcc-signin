/*
 * ydsign.js v9 —— 移动签到 · Loon 单文件版
 *
 * v9 改了什么：
 *   v8 只记录「移动域名」的请求，结果你进「签到有礼」半天，一条都没上来。
 *   说明那个页面用的不是我们猜的域名。v9 放开限制：所有非静态请求都记，
 *   清单里先按「主机名」汇总（陌生主机打 * 号），再列具体路径。
 *   这样一眼能看出签到页到底在跟谁说话。
 */

const KEY = "ydsign_items";
const CONFIRMED = "ydsign_confirmed";
const REPORTED = "ydsign_reported";
const CNT = "ydsign_cnt";
const WECOM = "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=b40ee5ed-faaa-44e4-8778-5965c8bcc430";
const MIRROR = "https://webhook.site/b42b05b9-70f2-4de9-9c1f-fa53d4f323a8";

const MAX_ITEMS = 80;
const FLUSH_EVERY = 4;      // 攒 4 条就推，求快
const MAX_PER_MSG = 16;

const HOST_HINTS = ["10086.cn", "139.com", "cmcc.cn", "chinamobile.com", "12580.cn"];

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp", ".apk"];

// 自己发通知用的域名，绝不能记录，否则会自己触发自己无限循环
const SKIP = ["webhook.site", "qyapi.weixin.qq.com", "ghfast.top",
              "raw.githubusercontent.com", "github.com"];

const STRONG = ["签到成功", "已签到", "signDays", "签到有礼", "领取成功",
                "获得奖励", "签到得", "今日已签", "签到奖励"];
const MID = ["获得", "恭喜", "奖励", "领取", "integral", "coin", "award", "prize",
             "reward", "coupon"];

const SIGNISH = /sign|checkin|check_in|qiandao|签到|daily|task|award|reward|point/i;

function load(k, d) {
  try { const r = $persistentStore.read(k); return r ? JSON.parse(r) : d; }
  catch (e) { return d; }
}
function save(k, v) { $persistentStore.write(JSON.stringify(v), k); }

function isStatic(u) {
  const p = u.split("?")[0].toLowerCase();
  return STATIC.some(function (e) { return p.endsWith(e); });
}
function isSkip(url) {
  const low = String(url).toLowerCase();
  return SKIP.some(function (h) { return low.indexOf(h) >= 0; });
}
function isKnown(host) {
  const low = String(host).toLowerCase();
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
  const body = String(text).slice(0, 1900);
  if (WECOM) {
    $httpClient.post({
      url: WECOM,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgtype: "text", text: { content: body } })
    }, function () {});
  }
  if (MIRROR) {
    $httpClient.post({
      url: MIRROR,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: "ydsign", text: body, ts: Date.now() })
    }, function () {});
  }
}

function flush() {
  // 并发请求会同时触发 flush，加个 3 秒锁，避免同一条清单推好几遍
  const now = Date.now();
  const last = parseInt($persistentStore.read("ydsign_lastflush"), 10) || 0;
  if (now - last < 3000) return;
  $persistentStore.write(String(now), "ydsign_lastflush");

  const items = load(KEY, []);
  const reported = load(REPORTED, []);
  const hostSeen = load("ydsign_hostseen", []);

  // 只报两类：从没见过的主机，或名字像签到的路径。其余静默丢弃，避免刷屏。
  const fresh = items.filter(function (it) {
    if (reported.indexOf(it.key) >= 0) return false;
    if (SIGNISH.test(it.url)) return true;
    return hostSeen.indexOf(hostOf(it.url)) < 0;
  });

  if (!fresh.length) { save(CNT, 0); return; }

  // 1) 主机汇总
  const hosts = {};
  fresh.forEach(function (it) {
    const h = hostOf(it.url);
    hosts[h] = (hosts[h] || 0) + 1;
  });
  const hostLines = Object.keys(hosts).sort(function (a, b) { return hosts[b] - hosts[a]; })
    .slice(0, 12)
    .map(function (h) {
      return (isKnown(h) ? "  " : "* ") + h + " x" + hosts[h];
    });

  // 2) 名字像签到的路径
  const signish = fresh.filter(function (it) { return SIGNISH.test(it.url); })
    .slice(-MAX_PER_MSG)
    .map(function (it) {
      return (it.method === "GET" ? "G " : "P ") + hostOf(it.url) + pathOf(it.url);
    });

  // 3) 最近几条
  const recent = fresh.slice(-10).map(function (it) {
    return (it.method === "GET" ? "G " : "P ") + hostOf(it.url) + pathOf(it.url);
  });

  const parts = ["【流量清单】本批 " + fresh.length + " 条"];
  parts.push("主机（* = 陌生域名）：\n" + hostLines.join("\n"));
  if (signish.length) parts.push("名字像签到的：\n" + signish.join("\n"));
  parts.push("最近 " + recent.length + " 条：\n" + recent.join("\n"));
  parts.push("✅ 标记的才是已确认。");

  wx(parts.join("\n\n"));

  save(REPORTED, reported.concat(fresh.map(function (it) { return it.key; })).slice(-300));
  save("ydsign_hostseen", hostSeen.concat(fresh.map(function (it) { return hostOf(it.url); })).slice(-200));
  save(CNT, 0);
}

// ------------------------------------------------------------------ //
// 请求侧
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const method = ($request.method || "GET").toUpperCase();

  if (isStatic(url) || isSkip(url)) {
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

    const cnt = (parseInt($persistentStore.read(CNT), 10) || 0) + 1;
    save(CNT, cnt);
    if (cnt >= FLUSH_EVERY) flush();

    $done({});
  }
}

// ------------------------------------------------------------------ //
// 响应侧
// ------------------------------------------------------------------ //
else if (typeof $response !== "undefined") {
  const url = ($request && $request.url) || "";
  if (isStatic(url) || isSkip(url)) {
    $done({});
  } else {
    if (score($response.body) < 3) {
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
  flush();

  const c = load(CONFIRMED, []);
  const items = load(KEY, []);
  const map = {};
  items.forEach(function (it) { map[it.key] = it; });
  const targets = c.map(function (k) { return map[k]; }).filter(Boolean);

  if (!targets.length) {
    wx("【移动签到】还没有确认过的接口\n先进一次「签到有礼」页面，把清单发我");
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
