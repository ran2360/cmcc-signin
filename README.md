# 移动签到 · Loon 插件

进一次签到页，之后每天 8:07 自动签到。不用抓包、不用复制、不用电脑。

## 订阅地址

```
https://raw.githubusercontent.com/ran2360/cmcc-signin/main/ydsign.plugin
```

Loon → 配置 → 插件 → 右上角 `+` → 粘贴上面地址 → 保存 → 重载配置。

## 然后用一次

打开中国移动 App → 进签到页 → 收到「已记住签到入口」通知 → 完成。

以后不用再进。

## 如果 raw 地址拉不下来

换 jsDelivr 镜像，把插件里的两处 `https://raw.githubusercontent.com/ran2360/cmcc-signin/main` 替换成 `https://cdn.jsdelivr.net/gh/ran2360/cmcc-signin@main`。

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
