import json, urllib.request
u = "https://ntfy.sh/ydsign-ran2360-x7k2/json?poll=1&since=all"
d = urllib.request.urlopen(u, timeout=25).read().decode()
msgs = []
for l in d.splitlines():
    if not l.strip():
        continue
    try:
        o = json.loads(l)
    except Exception:
        continue
    if o.get("event") == "message":
        msgs.append(o.get("message", ""))
print("ntfy 收到消息:", len(msgs), "条")
for m in msgs:
    print("  ->", m[:150])
