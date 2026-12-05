import io, re
src = io.open(r"F:\DeepSeek Harness 工作区\cmcc-signin-repo\y18.js", encoding="utf-8").read()
src = src.replace('const VER = "v18";', 'const VER = "v19";')
src = src.replace('y18.js v18', 'y19.js v19')
src = src.replace('const NTFY = "https://ntfy.sh/ydsign-ran2360-x7k2";',
                  'const LAN = "http://192.168.0.51:8899/log";')
src = src.replace('const MIRROR2 = "https://webhook.site/e9adaa67-25e9-40d2-b7e3-2475c95f7857";', '')

old_ntfy = '''  $httpClient.post({
    url: NTFY,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: body
  }, function () {});'''
new_ntfy = '''  // 局域网收集器：同一 Wi-Fi 下直连本机，不经外网
  $httpClient.post({
    url: LAN,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: body
  }, function () {});'''
src = src.replace(old_ntfy, new_ntfy)

old_m2 = '''  // 备用通道：新 token，避开旧 token 的 429
  $httpClient.post({
    url: MIRROR2,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "ydsign", text: body, ts: Date.now() })
  }, function () {});'''
src = src.replace(old_m2, '')

io.open(r"F:\DeepSeek Harness 工作区\cmcc-signin-repo\y19.js", "w", encoding="utf-8", newline="\n").write(src)
print("written")
