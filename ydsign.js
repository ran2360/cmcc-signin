/*
 * ydsign.js —— 移动签到 · Loon 单文件版
 *
 * 它替你做的事：
 *   你第一次进签到页的时候，它悄悄把这条请求（URL + 全部请求头）记下来；
 *   之后每天定时，它自己拿这份记录去签，还会先刷新一次会话，防止 cookie 过期。
 *
 * 你不需要复制任何东西，也不需要看抓包记录。
 *
 * ── Loon 配置（三个条目，都放在同一个配置文件里）──────────────────
 *
 *   [MITM]
 *   hostname = %APPEND% *.10086.cn, *.139.com
 *
 *   [Script]
 *   http-request ^https?:\/\/(wx|act|touch|jf|m)\.10086\.cn\/ script-path=ydsign.js, requires-body=true, tag=移动签到-记录, enabled=true
 *   cron "0 7 8 * * *" script-path=ydsign.js, tag=移动签到-执行, enabled=true
 *
 * 装法见同目录 使用说明.md，全程在手机 Loon 里点，不用电脑。
 */

// ==================== 可调 ====================
const KEY = "ydsign_items";
const MAX_ITEMS = 12;
const WECOM = "";   // 想推微信就填 webhook，留空则只弹通知
// =============================================

const HOSTS = ["10086.cn", "139.com"];
const SIGN_HINTS = ["taskCenter", "sign", "clockin", "daily", "receive", "draw", "task"];
const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".map", ".woff"];

function load() {
  try {
    const raw = $persistentStore.read(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) { return []; }
}

function save(items) {
  $persistentStore.write(JSON.stringify(items.slice(-MAX_ITEMS)), KEY);
}

function isStatic(u) {
  const p = u.split("?")[0].toLowerCase();
  return STATIC.some(function (e) { return p.endsWith(e); });
}

function kindOf(url) {
  const low = url.toLowerCase();
  if (low.indexOf("taskcenter/index") >= 0 || (low.indexOf("index") >= 0 && low.indexOf("mobile=") >= 0)) {
    return "refresh";
  }
  if (SIGN_HINTS.some(function (k) { return low.indexOf(k) >= 0; })) return "sign";
  return "other";
}

function push(title, body) {
  $notification.post("移动签到", title, body || "");
  if (WECOM) {
    $httpClient.post({
      url: WECOM,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msgtype: "text", text: { content: title + "\n" + (body || "") } })
    }, function () {});
  }
}

function get(url, headers, cb) {
  $httpClient.get({ url: url, headers: headers || {}, timeout: 20 }, function (err, resp, data) {
    cb(err, resp, data);
  });
}

function call(method, url, headers, body, cb) {
  const opt = { url: url, headers: headers || {}, body: body || undefined, timeout: 20 };
  if (String(method).toUpperCase() === "GET") {
    $httpClient.get(opt, cb);
  } else {
    $httpClient.post(opt, cb);
  }
}

// ------------------------------------------------------------------ //
// 模式一：记录（http-request）
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const low = url.toLowerCase();

  const hostOk = HOSTS.some(function (h) { return low.indexOf(h) >= 0; });
  if (!hostOk || isStatic(url)) {
    $done({});
  } else {
    const kind = kindOf(url);
    if (kind === "other") {
      $done({});
    } else {
      const key = ($request.method || "GET").toUpperCase() + " " + url.split("?")[0];
      const items = load();
      const idx = items.findIndex(function (it) { return it.key === key; });

      const item = {
        key: key,
        kind: kind,
        url: url,
        method: ($request.method || "GET").toUpperCase(),
        headers: $request.headers || {},
        body: $request.body || "",
        ts: Date.now()
      };

      if (idx >= 0) items[idx] = item; else items.push(item);
      save(items);

      $notification.post("已记住签到入口", kind === "refresh" ? "刷新链接" : "签到接口",
                         url.split("?")[0].slice(-40));
      $done({});
    }
  }
}

// ------------------------------------------------------------------ //
// 模式二：执行（cron）
// ------------------------------------------------------------------ //
else if (typeof $request === "undefined") {
  const items = load();
  if (!items.length) {
    push("还没记录到入口", "打开中国移动 App，进一次签到页面，再回来");
    $done({});
  } else {
    const refresh = items.filter(function (i) { return i.kind === "refresh"; }).pop();
    const signs = items.filter(function (i) { return i.kind === "sign"; });

    const lines = [];
    let done = 0;

    function finish() {
      const txt = lines.length ? lines.join("\n") : "没有可执行的签到";
      push("签到完成 " + done + "/" + signs.length, txt);
      $done({});
    }

    function runSigns(sid) {
      if (!signs.length) { finish(); return; }

      let i = 0;
      function next() {
        if (i >= signs.length) { finish(); return; }
        const it = signs[i++];

        let headers = {};
        for (const k in it.headers) headers[k] = it.headers[k];

        // 用新的 d.sid 覆盖旧的
        if (sid) {
          for (const k in headers) {
            if (k.toLowerCase() === "cookie") {
              if (/d\.sid=[^;]*/.test(headers[k])) {
                headers[k] = headers[k].replace(/d\.sid=[^;]*/, "d.sid=" + sid);
              } else {
                headers[k] = headers[k] + (headers[k] ? "; " : "") + "d.sid=" + sid;
              }
            }
          }
        }

        call(it.method, it.url, headers, it.body, function (err, resp, data) {
          const text = String(data || "");
          let verdict;
          if (err) verdict = "网络错误 " + err;
          else if (/rtnCode"\s*:\s*"0"/.test(text) || /"code"\s*:\s*"?0"?/.test(text) || /成功/.test(text)) {
            verdict = "成功";
            done++;
          } else if (/已签到|重复|-9999|1001/.test(text)) {
            verdict = "今天已签过";
            done++;
          } else {
            verdict = "返回 " + text.slice(0, 60);
          }
          lines.push(it.url.split("?")[0].split("/").pop() + " → " + verdict);
          next();
        });
      }
      next();
    }

    if (refresh) {
      get(refresh.url, refresh.headers, function (err, resp, data) {
        let sid = null;
        if (!err && resp && resp.headers) {
          const sc = resp.headers["Set-Cookie"] || resp.headers["set-cookie"] || "";
          const m = /d\.sid=([^;,\s]+)/.exec(sc);
          if (m) sid = m[1];
        }
        runSigns(sid);
      });
    } else {
      runSigns(null);
    }
  }
}

// 模式三：其他（http-response 等），什么都不做
else {
  $done({});
}
