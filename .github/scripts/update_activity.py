"""產生 About Me 解題格子圖的資料 assets/activity.json。

內容是 {OJ: {題目: 第一次 AC 的日期（台灣時間）}}，所以同一題重複 AC 只算一次。
某個 OJ 抓取失敗時保留它原本的資料，不影響其他 OJ。
"""
import gzip
import http.cookiejar
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "_data" / "activity.yml"
OUTPUT = ROOT / "assets" / "activity.json"
TAIWAN = timezone(timedelta(hours=8))
CSES_TIME = ZoneInfo("Europe/Helsinki")


def fetch(url, **params):
    request = urllib.request.Request(
        url + "?" + urllib.parse.urlencode(params),
        headers={"Accept-Encoding": "gzip", "User-Agent": "activity-updater"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        body = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            body = gzip.decompress(body)
    time.sleep(1)
    return body.decode("utf-8")


def first_accepted(submissions):
    """[(題目, 時間)] -> {題目: 最早的日期}"""
    first = {}
    for problem, second in submissions:
        first[problem] = min(second, first.get(problem, second))
    return {p: datetime.fromtimestamp(s, TAIWAN).strftime("%Y-%m-%d") for p, s in first.items()}


def atcoder(user, old):
    accepted, start = [], 0
    while True:
        page = json.loads(fetch("https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions",
                                user=user, from_second=start))
        accepted += [(s["problem_id"], s["epoch_second"]) for s in page if s["result"] == "AC"]
        if len(page) < 500:
            return first_accepted(accepted)
        start = max(s["epoch_second"] for s in page) + 1


def codeforces(user, old):
    rows = json.loads(fetch("https://codeforces.com/api/user.status", handle=user))["result"]
    return first_accepted(
        (f"{s['problem'].get('contestId', s['problem'].get('problemsetName', ''))}{s['problem']['index']}",
         s["creationTimeSeconds"])
        for s in rows if s.get("verdict") == "OK")


def tioj_like(base, contests=False):
    """TIOJ、NTUCPC OJ 和 Sprout OJ 是同一套系統，從公開的提交列表讀取，時間已經是台灣時間。

    比賽中的提交不在一般列表裡，contests=True 時另外讀每場比賽的提交列表。
    """
    def submissions(path, user, solved):
        for page in range(1, 1000):
            html = fetch(base + path, filter_username=user, filter_status="AC", page=page)
            table = re.search(r"<tbody.*?>(.*?)</tbody>", html, re.S)
            if not table:
                raise ValueError(f"{path} 找不到提交列表")
            rows = re.findall(r"<tr.*?</tr>", table[1], re.S)
            for row in rows:
                if f'href="/users/{user}"' not in row:
                    raise ValueError("列表裡有別人的提交")
                problem = re.search(r'href="[^"]*/problems/(\d+)"', row)[1]
                date = re.search(r"<td>\s*(\d{4}-\d\d-\d\d) ", row)[1]
                solved[problem] = min(date, solved.get(problem, date))
            if f"page={page + 1}" not in html:
                return
        raise ValueError("提交列表的頁數異常")

    def load(user, old):
        solved = dict(old)
        submissions("/submissions", user, solved)
        # 第一次讀所有比賽，之後只看最新一頁的比賽
        for page in range(1, 1000 if contests and not old else 2 if contests else 1):
            html = fetch(base + "/contests", page=page)
            for contest in sorted(set(re.findall(r'href="/contests/(\d+)"', html)), key=int):
                try:
                    submissions(f"/contests/{contest}/submissions", user, solved)
                except (ValueError, urllib.error.HTTPError) as error:  # 沒有公開的比賽
                    print(f"略過比賽 {contest}：{error}")
            if f"page={page + 1}" not in html:
                break
        return solved
    return load


def cses(user, old):
    """登入後逐題讀提交紀錄；已經有日期的題目不再重抓。帳密來自 GitHub Secrets，不可印出來。"""
    name, password = os.environ.get("CSES_USERNAME"), os.environ.get("CSES_PASSWORD")
    if not (name and password):
        raise ValueError("沒有設定 CSES_USERNAME 和 CSES_PASSWORD")
    opener = urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    opener.addheaders = [("User-Agent", "activity-updater")]

    def page(path, form=None):
        body = urllib.parse.urlencode(form).encode() if form else None
        with opener.open("https://cses.fi" + path, body, timeout=60) as response:
            html = response.read().decode("utf-8")
        time.sleep(0.5)
        return html

    token = re.search(r'name="csrf_token" value="(\w+)"', page("/login"))[1]
    home = page("/login", {"csrf_token": token, "nick": name, "pass": password})
    if f'href="/user/{user}"' not in home:
        raise ValueError("登入失敗，或登入的不是設定的帳號")

    solved = {}
    for item in page("/problemset/list/").split('<li class="task">')[1:]:
        if "task-score icon full" not in item:
            continue
        task = re.search(r"/problemset/task/(\d+)", item)[1]
        if task in old:
            solved[task] = old[task]
            continue
        path = f"/problemset/view/{task}/"
        html = page(path)
        # 提交很多次時會分頁，第一次 AC 可能在後面的頁
        for number in range(2, max(map(int, re.findall(rf'href="{path}(\d+)"', html)), default=1) + 1):
            html += page(f"{path}{number}")
        rows = re.findall(r"<tr>.*?</tr>", html, re.S)
        accepted = [re.search(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d", row)[0]
                    for row in rows if "task-score icon full" in row]
        if not accepted:
            raise ValueError(f"題目 {task} 找不到 AC 紀錄")
        first = datetime.fromisoformat(min(accepted)).replace(tzinfo=CSES_TIME)
        solved[task] = first.astimezone(TAIWAN).strftime("%Y-%m-%d")
    return solved


SOURCES = {
    "atcoder": ("AtCoder", atcoder),
    "codeforces": ("Codeforces", codeforces),
    "cses": ("CSES", cses),
    "tioj": ("TIOJ", tioj_like("https://tioj.ck.tp.edu.tw")),
    "ntucpc": ("NCOJ", tioj_like("https://oj.ntucpc.org", contests=True)),
    "sprout": ("SPOJ", tioj_like("https://tioj.sprout.tw", contests=True)),
}


def main():
    config = dict(re.findall(r"^(\w+):[ \t]*([^\s#]+)", CONFIG.read_text("utf-8"), re.M))
    old = json.loads(OUTPUT.read_text("utf-8")) if OUTPUT.exists() else {}
    new = {}
    for key, (name, load) in SOURCES.items():
        if key not in config:
            continue
        try:
            solved = load(config[key], old.get(name, {}))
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
