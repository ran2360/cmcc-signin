import json, urllib.request
u="https://ntfy.sh/ydsign-ran2360-x7k2/json?poll=1&since=all"
try:
    d=urllib.request.urlopen(u, timeout=20).read().decode()
    lines=[l for l in d.splitlines() if l.strip()]
    msgs=[]
    for l in lines:
        try:
            o=json.loads(l)
            if o.get("event")=="message": msgs.append(o.get("message",""))
        except: pass
    print("消息条数:", len(msgs))
    for m in msgs[-5:]:
        print("---")
        print(m[:600])
except Exception as e:
    print("读取失败:", e)
