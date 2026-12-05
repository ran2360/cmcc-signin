# -*- coding: utf-8 -*-
"""本地收集器：手机 POST 到这个地址，内容追加到 _local_inbox.jsonl

启动：python _collector.py
监听：0.0.0.0:8899
接口：POST /log   任意 body
      GET  /dump  返回最近 50 条
"""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "_local_inbox.jsonl")
PORT = 8899


class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n).decode("utf-8", "replace") if n else ""
        with open(OUT, "a", encoding="utf-8") as f:
            f.write(json.dumps({"at": self.log_date_time_string(), "body": raw},
                               ensure_ascii=False) + "\n")
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"ok":true}')

    def do_GET(self):
        items = []
        if os.path.exists(OUT):
            with open(OUT, encoding="utf-8") as f:
                items = f.readlines()[-50:]
        body = "".join(items).encode("utf-8")
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    print("collector listening on 0.0.0.0:%d -> %s" % (PORT, OUT), flush=True)
    HTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
