/**
 * 移动签到 · 安卓无障碍版（AutoX.js）
 *
 * 原理：让手机自己"用手指点"，模拟你本人操作。
 *      不抓包、不要 cookie、不碰接口、不管它响应加不加密。
 *
 * 适用：LineageOS 24 备用机（或任何安卓机）
 * 依赖：AutoX.js（免费开源，装 APK 即可，不需要 root）
 *
 * 用法：
 *   1. 装 AutoX.js → 授予「无障碍服务」「后台弹出界面」「电池不优化」
 *   2. 备用机上装「中国移动」App，登录同一个账号
 *   3. 把本文件放到 /sdcard/脚本/移动签到.js
 *   4. AutoX.js 里打开 → 点运行 → 看一遍它怎么点
 *   5. 确认没问题 → AutoX.js「定时任务」设成每天 8:00
 *
 * 跑不通就改 CONFIG 里的关键词，不用改逻辑。
 * 失败会截图存到 /sdcard/签到失败_时间.png，发我。
 */

// ==================== 改这里 ====================
const CONFIG = {
  appName: "中国移动",
  packageName: "com.greenpoint.android.mc10086.activity",

  // 进入签到页的入口文字
  entryKeywords: ["签到有礼", "每日签到", "签到领", "签到", "打卡"],

  // 签到页里那个按钮的文字
  buttonKeywords: ["立即签到", "签到", "打卡", "领取"],

  // 弹窗按钮，出现就点掉
  dismissTexts: ["知道了", "我知道了", "关闭", "取消", "稍后再说",
                 "开心收下", "确定", "以后再说", "不再提示", "去使用"],

  launchWait: 9000,   // 启动 App 等多久
  stepWait: 2500,     // 每步操作后等多久
  maxTries: 3,        // 每步最多重试几次

  webhook: "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=b40ee5ed-faaa-44e4-8778-5965c8bcc430",
  pushResult: true,
  screenshotOnFail: true,
};
// ===============================================

auto.waitFor();
console.show();
console.setSize(device.width, Math.floor(device.height * 0.32));

const logLines = [];
function L(msg) {
  const line = "[" + new Date().toTimeString().slice(0, 8) + "] " + msg;
  logLines.push(line);
  console.log(line);
}

function push(text) {
  if (!CONFIG.pushResult || !CONFIG.webhook) return;
  try {
    http.postJson(CONFIG.webhook, { msgtype: "text", text: { content: text } });
  } catch (e) {
    L("推送失败: " + e);
  }
}

function shot(tag) {
  if (!CONFIG.screenshotOnFail) return "";
  try {
    const p = "/sdcard/签到失败_" + tag + "_" + Date.now() + ".png";
    images.save(images.captureScreen(), p);
    L("截图: " + p);
    return p;
  } catch (e) {
    L("截图失败: " + e);
    return "";
  }
}

// ---------- 基础动作 ----------
function tapNode(n) {
  if (!n) return false;
  let target = n;
  for (let d = 0; d < 5 && target && !target.clickable(); d++) target = target.parent();
  try {
    if (target) return target.click();
  } catch (e) {}
  try {
    const b = (target || n).bounds();
    return click(b.centerX(), b.centerY());
  } catch (e) {
    return false;
  }
}

function dismiss() {
  for (let i = 0; i < 3; i++) {
    let hit = false;
    for (const t of CONFIG.dismissTexts) {
      const n = text(t).findOnce() || desc(t).findOnce();
      if (n) {
        tapNode(n);
        L("  关掉弹窗「" + t + "」");
        hit = true;
        sleep(700);
        break;
      }
    }
    if (!hit) break;
  }
}

function wait(ms) {
  sleep(ms || CONFIG.stepWait);
  dismiss();
}

/** 在屏幕上找第一个包含任一关键词的控件 */
function findAny(keywords) {
  for (const kw of keywords) {
    const n = text(kw).findOnce() || textContains(kw).findOnce() || descContains(kw).findOnce();
    if (n) return { node: n, kw: kw };
  }
  return null;
}

/** 找所有含关键词的控件 */
function findAll(keywords) {
  const out = [];
  for (const kw of keywords) {
    const ns = textContains(kw).find();
    if (ns) for (const n of ns) out.push({ node: n, kw: kw });
  }
  return out;
}

// ---------- 业务步骤 ----------
function openApp() {
  L("启动 " + CONFIG.appName);
  app.launchApp(CONFIG.appName);
  sleep(CONFIG.launchWait);
  dismiss();
  L("  当前界面: " + currentPackage() + " / " + (currentActivity() || ""));
}

function goMine() {
  L("切到「我的」");
  const hit = findAny(["我的", "我的移动", "个人中心"]);
  if (!hit) { L("  没找到「我的」"); return false; }
  tapNode(hit.node);
  wait();
  return true;
}

/** 在「我的」页面找签到入口并点进去 */
function openSignPage() {
  for (let t = 0; t < CONFIG.maxTries; t++) {
    const hit = findAny(CONFIG.entryKeywords);
    if (!hit) {
      L("  第 " + (t + 1) + " 次没找到签到入口，往下滑一点");
      swipe(device.width / 2, device.height * 0.75,
            device.width / 2, device.height * 0.35, 500);
      sleep(1500);
      dismiss();
      continue;
    }
    L("  点入口「" + hit.kw + "」");
    tapNode(hit.node);
    wait(3000);
    return true;
  }
  return false;
}

/** 在签到页里点那个按钮 */
function clickSignButton() {
  const cands = findAll(CONFIG.buttonKeywords);
  if (!cands.length) {
    L("  页面上没有签到按钮");
    return false;
  }

  // 优先点屏幕下半部分的（按钮通常在内容区）
  cands.sort(function (a, b) {
    const ay = a.node.bounds().centerY();
    const by = b.node.bounds().centerY();
    return by - ay;
  });

  for (const c of cands) {
    const label = (c.node.text() || c.kw).slice(0, 16);
    L("  点按钮「" + label + "」");
    if (tapNode(c.node)) {
      wait(2500);
      // 点完看看有没有"签到成功"之类
      const ok = findAny(["签到成功", "已签到", "领取成功", "获得", "恭喜"]);
      if (ok) { L("  命中提示「" + ok.kw + "」"); return true; }
      return true;
    }
  }
  return false;
}

// ---------- 主流程 ----------
function main() {
  openApp();
  goMine();
  const opened = openSignPage();
  if (!opened) {
    shot("noentry");
    return { ok: false, msg: "没找到签到入口" };
  }
  const clicked = clickSignButton();
  if (!clicked) {
    shot("nobutton");
    return { ok: false, msg: "进了签到页但没找到按钮" };
  }
  return { ok: true, msg: "已点签到" };
}

// ---------- 跑 ----------
let result;
try {
  result = main();
} catch (e) {
  L("出错: " + e);
  shot("error");
  result = { ok: false, msg: "异常: " + e };
}

const summary = "【移动签到】" + (result.ok ? "✅ " : "❌ ") + result.msg +
                "\n" + logLines.slice(-6).join("\n");
push(summary);
toast(summary);
L("结束");
sleep(1500);
home();
