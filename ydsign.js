/*
 * ydsign.js v4 —— 移动签到 · Loon 单文件版
 *
 * v4 改了什么：
 *   1. 加「脚本已加载」自证通知（独立 key，不受旧版本干扰）
 *   2. 路径像签到但返回里没有关键词时，把返回内容前 80 字推出来
 *      —— 这是给你我看的，用来判断接口到底返回什么
 *   3. 每条路径只提示一次，最多 3 条，不刷屏
 */

const KEY = "ydsign_items";
const READY = "ydsign_ready_v4";
const CONFIRMED = "ydsign_confirmed_v4";
const MAX_ITEMS = 20;
const MAX_NOTICE = 3;
const WECOM = "";

const HOST_HINTS = ["10086.cn", "139.com", "cmcc.cn", "chinamobile.com"];

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp"];

const BLACKLIST = ["refreshsession", "report", "gettoast", "getprov", "pushmessage",
                   "heartbeat", "collect", "track", "monitor", "getconfig",
                   "version", "update", "upload", "download", "logout", "login"];

// 路径里出现这些 → 值得记录
const PATH_HINTS = ["sign", "taskcenter", "qiandao", "clock", "daily", "receive",
                    "draw", "lottery", "award", "prize", "reward", "point",
                    "integral", "coin", "benefit", "welfare", "act"];

// 路径像签到 → 即使返回没关键词也要报一次
const STRONG_PATH = ["signin", "sign_in", "sign-in", "/sign", "qiandao", "clockin",
                     "taskcenter/sign", "signin/sign"];

const STRONG = ["签到成功", "已签到", "signDays", "签到有礼", "领取成功",
                "获得奖励", "签到得", "今日已签"];
const MID = ["获得", "恭喜", "奖励", "领取", "integral", "coin", "award", "prize",
             "reward", "coupon"];

function load(k) {
  try { const r = $persistentStore.read(k); return r ? JSON.parse(r) : []; }
  catch (e) { return []; }
}
function save(k, v) { $persistentStore.write(JSON.stringify(v), k); }

function isStatic(u) {
  const p = u.split("?")[0].toLowerCase();
  return STATIC.some(function (e) { return p.endsWith(e); });
}
function isMobileHost(url) {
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

function scoreBody(body) {
  if (!body) return 0;
  const t = String(body).slice(0, 20000);
  let s = 0;
  for (const w of STRONG) if (t.indexOf(w) >= 0) s += 3;
  for (const w of MID) if (t.indexOf(w) >= 0) s += 1;
  return s;
}

function notify(title, body) {
  $notification.post("移动签到", title, body || "");
  if (WECOM) {
    $httpClient.post({
      url: WECOM,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgtype: "text", text: { content: title + "\n" + (body || "") } })
    }, function () {});
  }
}

function call(method, url, headers, body, cb) {
  const opt = { url: url, headers: headers || {}, body: body || undefined, timeout: 20 };
  if (String(method).toUpperCase() === "GET") $httpClient.get(opt, cb);
  else $httpClient.post(opt, cb);
}

// ------------------------------------------------------------------ //
// 模式一：记录（http-request，基本静默）
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const method = ($request.method || "GET").toUpperCase();

  if (!isMobileHost(url)) {
    $done({});
  } else {
    // 自证：v4 第一次看到移动流量时弹一次
    if (!($persistentStore.read(READY) || "")) {
      $persistentStore.write("1", READY);
      notify("脚本已加载 v4", "看到 " + hostOf(url) + "，开始工作");
    }

    const low = url.toLowerCase();
    const worth = PATH_HINTS.some(function (h) { return low.indexOf(h) >= 0; });
    if (!worth || isStatic(url) || isNoise(url)) {
      $done({});
    } else {
      const key = method + " " + url.split("?")[0];
      const items = load(KEY);
      const idx = items.findIndex(function (it) { return it.key === key; });
      const item = {
        key: key, url: url, method: method,
        headers: $request.headers || {}, body: $request.body || "", ts: Date.now()
      };
      if (idx >= 0) items[idx] = item; else items.push(item);
      save(KEY, items);
      $done({});
    }
  }
}

// ------------------------------------------------------------------ //
// 模式二：判定（http-response）
// ------------------------------------------------------------------ //
else if (typeof $response !== "undefined") {
  const url = ($request && $request.url) || "";
  if (!isMobileHost(url) || isStatic(url) || isNoise(url)) {
    $done({});
  } else {
    const body = String($response.body || "");
    const s = scoreBody(body);
    const low = url.toLowerCase();
    const strongPath = STRONG_PATH.some(function (p) { return low.indexOf(p) >= 0; });

    const key = (($request && $request.method) || "GET").toUpperCase() + " " + url.split("?")[0];
    const seen = load(CONFIRMED);

    if (seen.indexOf(key) >= 0) {
      $done({});
    } else if (s >= 3) {
      seen.push(key); save(CONFIRMED, seen.slice(-10));
      if (seen.length <= MAX_NOTICE) notify("确认签到接口", pathOf(url) + "\n" + hostOf(url));

      const items = load(KEY);
      if (items.findIndex(function (it) { return it.key === key; }) < 0 && $request) {
        items.push({ key: key, url: url, method: (($request.method) || "GET").toUpperCase(),
                     headers: $request.headers || {}, body: $request.body || "", ts: Date.now() });
        save(KEY, items);
      }
      $done({});
    } else if (strongPath) {
      // 路径像签到，但返回里没关键词 —— 把返回内容报出来，供判断
      seen.push(key); save(CONFIRMED, seen.slice(-10));
      if (seen.length <= MAX_NOTICE) {
        notify("疑似签到，返回无关键词", pathOf(url) + "\n" +
               body.replace(/\s+/g, " ").slice(0, 80));
      }
      $done({});
    } else {
      $done({});
    }
  }
}

// ------------------------------------------------------------------ //
// 模式三：执行（cron）
// ------------------------------------------------------------------ //
else if (typeof $request === "undefined") {
  const items = load(KEY);
  if (!items.length) {
    notify("还没记录到入口", "打开 App 进签到页并点签到");
    $done({});
  } else {
    const lines = [];
    let ok = 0, i = 0;
    function finish() {
      notify("签到完成 " + ok + "/" + items.length,
             lines.length ? lines.join("\n") : "没有可执行的签到");
      $done({});
    }
    function next() {
      if (i >= items.length) { finish(); return; }
      const it = items[i++];
      call(it.method, it.url, it.headers, it.body, function (err, resp, data) {
        const text = String(data || "");
        let v;
        if (err) v = "网络错误";
        else if (/rtnCode"\s*:\s*"0"/.test(text) || /"code"\s*:\s*"?0"?/.test(text) || /成功/.test(text)) {
          v = "成功"; ok++;
        } else if (/已签到|重复|-9999|1001/.test(text)) {
          v = "今天已签过"; ok++;
        } else {
          v = "返回 " + text.slice(0, 40);
        }
        lines.push(pathOf(it.url).split("/").pop() + " → " + v);
        next();
      });
    }
    next();
  }
}

else {
  $done({});
}
