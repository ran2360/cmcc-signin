# -*- coding: utf-8 -*-
"""取 GitHub 授权 → 建仓库 → 生成 Loon 插件 → 推送。结果写 _publish_result.json"""
import json, os, subprocess, sys, time, urllib.error, urllib.request

REPO_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_NAME = "cmcc-signin"
LOG = os.path.join(REPO_DIR, "_publish.log")
OUT = os.path.join(REPO_DIR, "_publish_result.json")


def log(msg):
    line = "[%s] %s" % (time.strftime("%H:%M:%S"), msg)
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(line + "\n")


def finish(**kw):
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(kw, f, ensure_ascii=False, indent=2)
    log("RESULT " + json.dumps(kw, ensure_ascii=False))
    sys.exit(0 if kw.get("ok") else 1)


def api(method, path, token, data=None):
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request("https://api.github.com" + path, data=body, method=method)
    req.add_header("Authorization", "token " + token)
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("User-Agent", "cmcc-signin-publisher")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            return r.status, json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or "{}")
        except Exception:
            return e.code, {}


# ---------- 1. 取授权 ----------
log("请求 GitHub 授权（浏览器会弹出来）")
env = dict(os.environ)
env["GCM_INTERACTIVE"] = "always"
env["GIT_TERMINAL_PROMPT"] = "0"

try:
    p = subprocess.run(
        ["git", "credential", "fill"],
        input="protocol=https\nhost=github.com\n\n",
        capture_output=True, text=True, timeout=420, env=env,
    )
except subprocess.TimeoutExpired:
    finish(ok=False, step="auth", error="等待授权超时（420 秒）")

creds = {}
for line in (p.stdout or "").splitlines():
    if "=" in line:
        k, v = line.split("=", 1)
        creds[k.strip()] = v.strip()

user = creds.get("username")
token = creds.get("password")
if not token:
    finish(ok=False, step="auth", error="没拿到凭据", stdout=p.stdout[-500:], stderr=p.stderr[-500:])
log("授权成功，账号 %s" % user)

# ---------- 1.5 把凭据存进 Windows 凭据管理器（关键：不存的话每次都要重新授权） ----------
approve_input = "protocol=https\nhost=github.com\nusername=%s\npassword=%s\n\n" % (user, token)
subprocess.run(["git", "credential", "approve"], input=approve_input,
               capture_output=True, text=True, env=env, timeout=60)

check_env = dict(os.environ)
check_env["GCM_INTERACTIVE"] = "never"
chk = subprocess.run(["git", "credential", "fill"],
                     input="protocol=https\nhost=github.com\n\n",
                     capture_output=True, text=True, env=check_env, timeout=60)
if "password=" in (chk.stdout or ""):
    log("凭据已持久化（以后 git push 不会再弹窗）")
else:
    log("警告：凭据未持久化，下次可能还要授权")

# ---------- 2. 建仓库 ----------
status, data = api("GET", "/user", token)
if status == 200:
    user = data.get("login") or user
log("当前账号: %s" % user)

status, data = api("POST", "/user/repos", token, {
    "name": REPO_NAME,
    "description": "Loon 中国移动签到插件：进一次签到页，之后每天自动签到",
    "private": False,
    "has_issues": False,
    "has_wiki": False,
    "auto_init": False,
})
if status == 201:
    log("仓库已创建")
elif status == 422:
    log("仓库已存在，继续使用")
else:
    finish(ok=False, step="create_repo", status=status, error=data.get("message", ""))

raw_base = "https://raw.githubusercontent.com/%s/%s/main" % (user, REPO_NAME)
jsdelivr_base = "https://cdn.jsdelivr.net/gh/%s/%s@main" % (user, REPO_NAME)

# ---------- 3. 生成插件 ----------
plugin_tpl = """#!name=移动签到
#!desc=进一次签到页，之后每天自动签到。不用抓包、不用复制。
#!system=ios

[MITM]
hostname = %APPEND% *.10086.cn, *.139.com

[Script]
http-request ^https?:\\/\\/(wx|act|touch|jf|m)\\.10086\\.cn\\/ script-path=__BASE__/ydsign.js, requires-body=true, tag=移动签到-记录, enabled=true
cron "0 7 8 * * *" script-path=__BASE__/ydsign.js, tag=移动签到-执行, enabled=true
"""
plugin = plugin_tpl.replace("__BASE__", raw_base)

with open(os.path.join(REPO_DIR, "ydsign.plugin"), "w", encoding="utf-8", newline="\n") as f:
    f.write(plugin)
log("插件已生成")

readme_tpl = """# 移动签到 · Loon 插件

进一次签到页，之后每天 8:07 自动签到。不用抓包、不用复制、不用电脑。

## 订阅地址

```
__RAW__/ydsign.plugin
```

Loon → 配置 → 插件 → 右上角 `+` → 粘贴上面地址 → 保存 → 重载配置。

## 然后用一次

打开中国移动 App → 进签到页 → 收到「已记住签到入口」通知 → 完成。

以后不用再进。

## 如果 raw 地址拉不下来

换 jsDelivr 镜像，把插件里的两处 `__RAW__` 替换成 `__JSD__`。

## 通知含义

| 通知 | 意思 |
|---|---|
| 已记住签到入口 · 刷新链接 | 记到 index 那条 |
| 已记住签到入口 · 签到接口 | 记到 sign 那条 |
| 签到完成 1/1 | 成功 |
| 今天已签过 | 正常 |
| 还没记录到入口 | MITM 没开或域名没加对 |

## 说明

- 脚本靠「你进签到页时经过 Loon 的那条请求」工作，所以第一次必须进一次页面
- 活动换皮后重新进一次页面即可，脚本会自动覆盖旧记录
- 只处理 10086 系域名，不碰其它流量
"""
readme = readme_tpl.replace("__RAW__", raw_base).replace("__JSD__", jsdelivr_base)

with open(os.path.join(REPO_DIR, "README.md"), "w", encoding="utf-8", newline="\n") as f:
    f.write(readme)

# ---------- 4. 推送 ----------
def run(args, **kw):
    r = subprocess.run(args, cwd=REPO_DIR, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        log("git %s 失败: %s" % (args[1] if len(args) > 1 else "", (r.stderr or r.stdout)[-400:]))
    return r.returncode

run(["git", "init", "-b", "main"])
run(["git", "config", "user.name", user])
run(["git", "config", "user.email", "%s@users.noreply.github.com" % user])
run(["git", "add", "-A"])
run(["git", "commit", "-m", "feat: Loon 移动签到插件（记录一次，每天自动签）"])
run(["git", "remote", "remove", "origin"])
run(["git", "remote", "add", "origin",
     "https://%s:%s@github.com/%s/%s.git" % (user, token, user, REPO_NAME)])

rc = run(["git", "push", "-u", "origin", "main", "--force"])
# 推送完把 token 从 remote 里摘掉
run(["git", "remote", "set-url", "origin",
     "https://github.com/%s/%s.git" % (user, REPO_NAME)])

if rc != 0:
    finish(ok=False, step="push", error="git push 失败")

finish(ok=True, user=user, repo="%s/%s" % (user, REPO_NAME),
       plugin_url=raw_base + "/ydsign.plugin",
       plugin_url_mirror=jsdelivr_base + "/ydsign.plugin",
       script_url=raw_base + "/ydsign.js",
       pages="https://github.com/%s/%s" % (user, REPO_NAME))
