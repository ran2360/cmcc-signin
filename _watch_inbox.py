# -*- coding: utf-8 -*-
"""轮询收件箱，一有新消息就写文件并退出（退出会唤醒主会话）。

以启动时的条数作为基线，只汇报之后新增的，避免重复读历史。
"""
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

    say("基线 %d 条，开始监听" % base)
    deadline = time.time() + MAX_WAIT
    seen = set()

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
            ts = payload.get("ts") or it.get("created_at")
            if ts in seen:
                continue
            seen.add(ts)
            fresh.append({"at": it.get("created_at"), "ts": ts,
                          "text": payload.get("text") or payload.get("content") or ""})

        if not fresh:
            continue

        with open(OUT, "a", encoding="utf-8") as f:
            for it in fresh:
                f.write(json.dumps(it, ensure_ascii=False) + "\n")

        say("收到 %d 条新消息" % len(fresh))
        for it in fresh:
            say("--- " + str(it["at"]))
            say(it["text"][:1200])
        return 0

    say("监听超时（3 小时没有新消息）")
    return 2


if __name__ == "__main__":
    sys.exit(main())
