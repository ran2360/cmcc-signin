req = "eaG/iPJ8h0OXBmnOv1OzY9mYeuVyU6tHV1eXxfCIVPyXoawmEiQtL7G68WF96UXgOIFt8V3lLI97vp6y4Gbsaf72PEpxr1Nu5n2JmrHH1iPsbqaSLkjp9JIO3MgSexzvOwsYP62GR/fD8wlN5ot+RyNo0hG+elBbPiAXyjcKZVcaMOTXKnxAqB1QfYqiCKPZZfua9zYSXQNJ4YHL25r7mpTvXdqVZUS/BcdIenPFJT6+Ro4ss6uGywif+LvD0qw/u/FnUXDfj8xyMh6ZlIQ/J5Dll0ieHbo70fvg5PFFRPuZrAdlWA576F3tHJ8kWbkfiq4xypBdU4WSFbl+oEC6MeOctBogY+84cceM1wtQ0wFAnnuHTcy3QLo9PztwIdS5j0UPaWX3qp6VzuEf"
resp = "ykytces3RB5DjwSlDJbk06EdxyH5Tm5Zw9kB+DV97stO8uDiryzTlfsWFLpHDW2qrO3nvsZp/jK43nSy21JeHvvXTgVK5bkfzcwiTszdBJZNl2DUJjwjS/H1SwwlAxbXDhh3kwZlNPdhYfmEP+YP6JcJhMW0Y2u5QRV6GxpBU0KByf/FjtoWXAmgz7lBpvjro3vBV899+0jmvNxD4waAz+iA21LcdCwb0gcdh/3Ux8Dlbh4Zz+adgNxKGFLjbzT/N1hBvZaCdWrM9SFGqVTKgKeV6uFMkYxMqTK/l9ueDJ0syzEPi4qFNnnMKBDs++p0d+fr+irHjBcpQUxHmZFDQ9F/d983xsrdONzynwygk8d8dUcyUb1+l8xvaL37z1rTrhjFMOBNdR6ePt8yIhWOGCXF5ceNgZ5KpVDBc8yzNRVDDgYieWpgauXjVkZZWpoR08CXh8Kyv//4UY+oxUu9vA0SQlVTBRv9CL3Z2YSV6jvvDBwGcAn9"
import base64
for name, s in (("请求体", req), ("响应体", resp)):
    pad = s + "=" * ((4 - len(s) % 4) % 4)
    try:
        raw = base64.b64decode(pad)
        print(name, "长度", len(s), "-> 解码", len(raw), "字节, 前16:", raw[:16].hex())
    except Exception as e:
        print(name, "不是标准 base64:", e)
print()
print("请求体开头:", req[:24])
print("响应体开头:", resp[:24])
print("共同前缀长度:", len([1 for a,b in zip(req,resp) if a==b][:0]) )
i = 0
while i < min(len(req), len(resp)) and req[i] == resp[i]:
    i += 1
print("逐字节相同前缀:", i, "字符 ->", req[:i])
