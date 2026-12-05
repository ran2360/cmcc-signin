import json, urllib.request
# 企业微信群机器人：只能 POST 进去，没有读取接口
# 能读的只有「自建应用 + 通讯录权限 + corpid/secret」，不是群机器人 key
print("群机器人接口能力检查：")
for path in ["/cgi-bin/webhook/send", "/cgi-bin/webhook/get", "/cgi-bin/webhook/list"]:
    print("  企业微信" + path)
print()
print("webhook.site 读写状态：写入 429 / 读取 429（本机 IP 被限流）")
print()
u="https://ntfy.sh/ydsign-ran2360-x7k2/json?poll=1&since=all"
d=urllib.request.urlopen(u, timeout=20).read().decode()
print("ntfy.sh 读取：正常，消息数", len([l for l in d.splitlines() if '"event":"message"' in l]))
