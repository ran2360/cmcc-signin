/*
 * ydsign.js v2 —— 移动签到 · Loon 单文件版
 *
 * v2 改了什么：
 *   1. 不再用 URL 正则筛域名，改成「先全接住，再在 JS 里判断」，避免域名猜错
 *   2. 只要 Loon 解密到一条移动流量，就弹一次「已接管」通知 —— 用来区分
 *      「脚本没跑起来」和「跑了但没匹配到」
 *   3. 判定放宽：POST 请求、或路径里带 sign/task/index/mobile= 都记下来
 */

const KEY = "ydsign_items";
const SEEN = "ydsign_seen";
const MAX_ITEMS = 15;
const WECOM = "";

// 只要域名里出现这些片段，就认为是中国移动的流量
const HOST_HINTS = ["10086.cn", "139.com", "cmcc.cn", "chinamobile.com", "migu.cn"];

const STATIC = [".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
                ".map", ".woff", ".woff2", ".ttf", ".mp4", ".mp3", ".webp"];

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

function isMobileHost(url) {
  const low = url.toLowerCase();
  return HOST_HINTS.some(function (h) { return low.indexOf(h) >= 0; });
}

function hostOf(url) {
  const m = /^https?:\/\/([^\/]+)/i.exec(url);
  return m ? m[1] : url.slice(0, 40);
}

function kindOf(url, method) {
  const low = url.toLowerCase();
  if (low.indexOf("taskcenter/index") >= 0 ||
      (low.indexOf("/index") >= 0 && low.indexOf("mobile=") >= 0)) return "refresh";
  if (low.indexOf("sign") >= 0 || low.indexOf("taskcenter") >= 0 ||
      low.indexOf("clockin") >= 0 || low.indexOf("daily") >= 0 ||
      low.indexOf("receive") >= 0 || low.indexOf("draw") >= 0 ||
      low.indexOf("task") >= 0) return "sign";
  if (String(method).toUpperCase() === "POST") return "sign";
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

function call(method, url, headers, body, cb) {
  const opt = { url: url, headers: headers || {}, body: body || undefined, timeout: 20 };
  if (String(method).toUpperCase() === "GET") $httpClient.get(opt, cb);
  else $httpClient.post(opt, cb);
}

// ------------------------------------------------------------------ //
// 模式一：记录（http-request）
// ------------------------------------------------------------------ //
if (typeof $request !== "undefined" && typeof $response === "undefined") {
  const url = $request.url || "";
  const method = ($request.method || "GET").toUpperCase();

  if (!isMobileHost(url)) {
    $done({});
  } else if (isStatic(url)) {
    // 静态资源也弹一次，证明 MITM 是通的
    const today = new Date().toDateString();
    const seen = $persistentStore.read(SEEN) || "";
    if (seen !== today) {
      $persistentStore.write(today, SEEN);
      push("已接管移动流量", "Loon 能看到 " + hostOf(url) + " 了，脚本是通的");
    }
    $done({});
  } else {
    const kind = kindOf(url, method);
    if (kind === "other") {
      $done({});
    } else {
      const key = method + " " + url.split("?")[0];
      const items = load();
      const idx = items.findIndex(function (it) { return it.key === key; });

      const item = {
        key: key, kind: kind, url: url, method: method,
        headers: $request.headers || {}, body: $request.body || "", ts: Date.now()
      };

      const isNew = idx < 0;
      if (isNew) items.push(item); else items[idx] = item;
      save(items);

      if (isNew) {
        push("已记住签到入口", (kind === "refresh" ? "刷新链接" : "签到接口") +
             "\n" + hostOf(url) + "\n" + url.split("?")[0].split("/").pop());
      }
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
    push("还没记录到入口", "打开中国移动 App 进一次签到页");
    $done({});
  } else {
    const refresh = items.filter(function (i) { return i.kind === "refresh"; }).pop();
    const signs = items.filter(function (i) { return i.kind === "sign"; });
    const lines = [];
    let ok = 0;

    function finish() {
      push("签到完成 " + ok + "/" + signs.length,
           lines.length ? lines.join("\n") : "没有可执行的签到");
      $done({});
    }

    function runSigns(sid) {
      if (!signs.length) { finish(); return; }
      let i = 0;
      function next() {
        if (i >= signs.length) { finish(); return; }
        const it = signs[i++];
        const headers = {};
        for (const k in it.headers) headers[k] = it.headers[k];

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
          let v;
          if (err) v = "网络错误";
          else if (/rtnCode"\s*:\s*"0"/.test(text) || /"code"\s*:\s*"?0"?/.test(text) || /成功/.test(text)) {
            v = "成功"; ok++;
          } else if (/已签到|重复|-9999|1001/.test(text)) {
            v = "今天已签过"; ok++;
          } else {
            v = "返回 " + text.slice(0, 50);
          }
          lines.push(it.url.split("?")[0].split("/").pop() + " → " + v);
          next();
        });
      }
      next();
    }

    if (refresh) {
      $httpClient.get({ url: refresh.url, headers: refresh.headers || {}, timeout: 20 },
        function (err, resp) {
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

else {
  $done({});
}
