# -*- coding: utf-8 -*-
"""轮询收件箱。只对「签到相关」消息唤醒主会话，其余噪音写文件后继续守。"""
import json
import os
import sys
import time
import urllib.request

UUID = "b42b05b9-70f2-4de9-9c1f-fa53d4f323a8"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "_inbox.jsonl")
API = "https://webhook.site/token/%s/requests?sorting=newest" % UUID
MAX_WAIT = 3 * 3600
INTERVAL = 15

# 命中这些才算「值得叫醒我」，其余当噪音
KEYS = ("taskCenter", "抓到", "签到返回", "确认签到", "疑似签到")


def say(msg):
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "backslashreplace").decode("ascii"), flush=True)


def fetch():
    req = urllib.request.Request(API, headers={"User-Agent": "inbox-watcher"})
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode())


def main():
    base = 0
    for _ in range(3):
        try:
            base = int(fetch().get("total") or 0)
            break
        except Exception:
            time.sleep(3)

    say("基线 %d 条，只对签到相关消息叫醒我" % base)
    deadline = time.time() + MAX_WAIT
    quiet = 0

    while time.time() < deadline:
        time.sleep(INTERVAL)
        try:
            data = fetch()
        except Exception:
            continue

        total = int(data.get("total") or 0)
        if total <= base:
            continue

        fresh = []
        for it in (data.get("data") or [])[: total - base]:
            try:
                payload = json.loads(it.get("content") or "{}")
            except Exception:
                payload = {"text": it.get("content") or ""}
            fresh.append({"at": it.get("created_at"),
                          "ts": payload.get("ts"),
                          "text": payload.get("text") or payload.get("content") or ""})
        base = total

        if not fresh:
            continue

        with open(OUT, "a", encoding="utf-8") as f:
            for it in fresh:
                f.write(json.dumps(it, ensure_ascii=False) + "\n")

        hits = [x for x in fresh if any(k in x["text"] for k in KEYS)]
        if not hits:
            quiet += len(fresh)
            say("噪音 %d 条已跳过（累计 %d）" % (len(fresh), quiet))
            continue

        say("命中 %d 条：" % len(hits))
        for it in hits:
            say("--- " + str(it["at"]))
            say(it["text"][:1500])
        return 0

    say("监听超时（3 小时没有签到相关消息）")
    return 2


if __name__ == "__main__":
    sys.exit(main())
