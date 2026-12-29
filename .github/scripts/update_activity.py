"""產生 About Me 解題格子圖的資料 assets/activity.json。

內容是 {OJ: {題目: 第一次 AC 的日期（台灣時間）}}，所以同一題重複 AC 只算一次。
某個 OJ 抓取失敗時保留它原本的資料，不影響其他 OJ。
"""
import gzip
import json
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "_data" / "activity.yml"
OUTPUT = ROOT / "assets" / "activity.json"
TAIWAN = timezone(timedelta(hours=8))


def fetch_json(url, **params):
    request = urllib.request.Request(
        url + "?" + urllib.parse.urlencode(params),
        headers={"Accept-Encoding": "gzip", "User-Agent": "activity-updater"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        body = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            body = gzip.decompress(body)
    time.sleep(1)
    return json.loads(body)


def first_accepted(submissions):
    """[(題目, 時間)] -> {題目: 最早的日期}"""
    first = {}
    for problem, second in submissions:
        first[problem] = min(second, first.get(problem, second))
    return {p: datetime.fromtimestamp(s, TAIWAN).strftime("%Y-%m-%d") for p, s in first.items()}


def atcoder(user):
    accepted, start = [], 0
    while True:
        page = fetch_json("https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions",
                          user=user, from_second=start)
        accepted += [(s["problem_id"], s["epoch_second"]) for s in page if s["result"] == "AC"]
        if len(page) < 500:
            return first_accepted(accepted)
        start = max(s["epoch_second"] for s in page) + 1


def codeforces(user):
    rows = fetch_json("https://codeforces.com/api/user.status", handle=user)["result"]
    return first_accepted(
        (f"{s['problem'].get('contestId', s['problem'].get('problemsetName', ''))}{s['problem']['index']}",
         s["creationTimeSeconds"])
        for s in rows if s.get("verdict") == "OK")


SOURCES = {
    "atcoder": ("AtCoder", atcoder),
    "codeforces": ("Codeforces", codeforces),
}


def main():
    config = dict(re.findall(r"^(\w+):[ \t]*([^\s#]+)", CONFIG.read_text("utf-8"), re.M))
    old = json.loads(OUTPUT.read_text("utf-8")) if OUTPUT.exists() else {}
    new = {}
    for key, (name, load) in SOURCES.items():
        if key not in config:
            continue
        try:
            solved = load(config[key])
            if not solved and old.get(name):
                raise ValueError("沒有任何 AC 紀錄")
        except Exception as error:
            print(f"::warning::{name} 更新失敗，保留舊資料：{error!r}")
            solved = old.get(name, {})
        new[name] = solved
        print(name, len(solved), "solved")
    OUTPUT.write_text(json.dumps(new, ensure_ascii=False, indent=1, sort_keys=True) + "\n", "utf-8")


if __name__ == "__main__":
    main()
