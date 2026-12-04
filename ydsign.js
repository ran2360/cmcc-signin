/*
 * ydsign.js v3 —— 移动签到 · Loon 单文件版
 *
 * v3 改了什么（针对 v2 刷屏的问题）：
 *   1. 请求侧不再发通知，只静默记录候选
 *   2. 用 http-response 看服务器返回，命中「签到/已签到/获得奖励」才算数
 *   3. 黑名单过滤掉 refreshSession / reportV2 / getToast / pushMessage 这类噪音
 *   4. 「已接管」每天只弹一次；「确认签到接口」每个地址只弹一次，最多 3 条
 */

const KEY = "ydsign_items";
const SEEN = "ydsign_seen";
const CONFIRMED = "ydsign_confirmed";
const MAX_ITEMS = 20;
const MAX_CONFIRM_NOTICE = 3;
const WECOM = "";

const HOST_HINTS = ["10086.cn", "139.com", "cmcc.cn", "chinamobile.com"];

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp"];

// 明显不是签到的路径，直接丢掉
const BLACKLIST = ["refreshsession", "report", "gettoast", "getprov", "pushmessage",
                   "heartbeat", "collect", "track", "monitor", "log", "config",
                   "getconfig", "init", "version", "update", "upload", "download"];

// 路径里出现这些，才值得记
const PATH_HINTS = ["sign", "taskcenter", "qiandao", "clock", "daily", "receive",
                    "draw", "lottery", "award", "prize", "reward", "point",
                    "integral", "coin", "benefit", "welfare", "act"];

// 响应侧：强特征
const STRONG = ["签到成功", "已签到", "signDays", "签到有礼", "领取成功", "获得奖励",
                "签到得", "今日已签"];
// 响应侧：中等特征
const MID = ["获得", "恭喜", "奖励", "领取", "integral", "coin", "award", "prize",
             "reward", "coupon", "流量", "话费"];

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
function isStaticOrNoise(u) { return isStatic(u) || isNoise(u); }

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
// 模式一：记录（http-request，静默）
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const method = ($request.method || "GET").toUpperCase();

  if (!isMobileHost(url)) {
    $done({});
  } else {
    // 每天弹一次「已接管」，证明脚本活着
    const today = new Date().toDateString();
    if (($persistentStore.read(SEEN) || "") !== today) {
      $persistentStore.write(today, SEEN);
      notify("已接管移动流量", "看到 " + hostOf(url) + " 了，脚本正常");
    }

    const low = url.toLowerCase();
    const worth = PATH_HINTS.some(function (h) { return low.indexOf(h) >= 0; });
    if (!worth || isStaticOrNoise(url)) {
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
// 模式二：判定（http-response）—— 靠服务器说了什么
// ------------------------------------------------------------------ //
else if (typeof $response !== "undefined") {
  const url = ($request && $request.url) || "";
  if (!isMobileHost(url) || isStaticOrNoise(url)) {
    $done({});
  } else {
    const s = scoreBody($response.body);
    if (s < 3) {
      $done({});
    } else {
      const key = (($request && $request.method) || "GET").toUpperCase() + " " + url.split("?")[0];
      const confirmed = load(CONFIRMED);
      if (confirmed.indexOf(key) >= 0) {
        $done({});
      } else {
        confirmed.push(key);
        save(CONFIRMED, confirmed.slice(-10));

        // 同时把这条请求本身存进候选池
        const items = load(KEY);
        const i = items.findIndex(function (it) { return it.key === key; });
        if (i < 0 && $request) {
          items.push({
            key: key, url: url,
            method: (($request.method) || "GET").toUpperCase(),
            headers: $request.headers || {}, body: $request.body || "", ts: Date.now()
          });
          save(KEY, items);
        }

        if (confirmed.length <= MAX_CONFIRM_NOTICE) {
          notify("确认签到接口", pathOf(url) + "\n" + hostOf(url));
        } else if (confirmed.length === MAX_CONFIRM_NOTICE + 1) {
          notify("已确认多个接口", "后续不再逐条提示，都记下来了");
        }
        $done({});
      }
    }
  }
}

// ------------------------------------------------------------------ //
// 模式三：执行（cron）
// ------------------------------------------------------------------ //
else if (typeof $request === "undefined") {
  const items = load(KEY);
  if (!items.length) {
    notify("还没记录到入口", "打开中国移动 App 进一次签到页并点签到");
    $done({});
  } else {
    const lines = [];
    let ok = 0;
    let i = 0;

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
