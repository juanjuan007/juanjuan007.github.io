"""產生 AtCoder 頁面用的資料。

assets/atcoder-data.json     AtCoder Problems (kenkoooo) 的比賽與題目
assets/atcoder-profile.json  AtCoder 個人頁上的排名與 rating 紀錄
_data/atcoder_index.json     每場比賽有哪些題號，Problem Solving 頁用來判斷題解是否已在列表上

瀏覽器無法跨網域讀取這些資料（沒有 CORS 標頭），所以存一份在自己的網站。
"""
import gzip
import json
import re
import time
import urllib.request
from pathlib import Path

RESOURCES = "https://kenkoooo.com/atcoder/resources/"
ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets" / "atcoder-data.json"
INDEX = ROOT / "_data" / "atcoder_index.json"
PROFILE = ROOT / "assets" / "atcoder-profile.json"


def fetch(url):
    request = urllib.request.Request(
        url,
        headers={"Accept-Encoding": "gzip", "User-Agent": "atcoder-table-updater"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        body = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            body = gzip.decompress(body)
    time.sleep(1)
    return body.decode("utf-8")


def dump(rows):
    # 一列一筆，更新時的 git diff 才會小
    return "[\n" + ",\n".join(
        json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]"


def column(contest, index):
    # 和 atcoder.js 的 columnOf 相同：ABC / ARC / AGC 的 Ex 算 H，F2 算 F
    if re.fullmatch(r"a[brg]c\d+", contest):
        return "h" if index == "Ex" else index[0].lower()
    return index.lower()


def update_problems():
    contests = json.loads(fetch(RESOURCES + "contests.json"))
    problems = json.loads(fetch(RESOURCES + "problems.json"))
    pairs = json.loads(fetch(RESOURCES + "contest-problem.json"))
    models = json.loads(fetch(RESOURCES + "problem-models.json"))
    if not (contests and problems and pairs and models):
        raise SystemExit("資料是空的，保留原本的檔案")

    by_contest = {}
    for p in pairs:
        by_contest.setdefault(p["contest_id"], []).append([p["problem_id"], p["problem_index"]])

    # [id, 名稱, 開始時間, [[題目 id, 題號], ...]]
    contest_rows = [
        [c["id"], c["title"], c["start_epoch_second"], sorted(by_contest[c["id"]])]
        for c in sorted(contests, key=lambda c: c["id"]) if c["id"] in by_contest
    ]
    # [id, 名稱, 所屬比賽, 題號, 難度或 null]
    problem_rows = [
        [p["id"], p["name"], p["contest_id"], p["problem_index"],
         models.get(p["id"], {}).get("difficulty")]
        for p in sorted(problems, key=lambda p: p["id"])
    ]
    OUTPUT.write_text(
        '{"contests":' + dump(contest_rows) + ',\n"problems":' + dump(problem_rows) + "}\n",
        encoding="utf-8")
    index = {row[0]: sorted({column(row[0], i) for _, i in row[3]}) for row in contest_rows}
    INDEX.write_text(
        "{\n" + ",\n".join(
            json.dumps(k) + ":" + json.dumps(v, separators=(",", ":")) for k, v in index.items()) + "\n}\n",
        encoding="utf-8")
    print(len(contest_rows), "contests,", len(problem_rows), "problems")



def update_profile():
    user = re.search(r"^user:\s*(\w+)", (ROOT / "_data" / "atcoder.yml").read_text("utf-8"), re.M)[1]
    page = fetch(f"https://atcoder.jp/users/{user}?lang=en")
    history = json.loads(re.search(r"rating_history\s*=\s*(\[.*?\]);", page)[1])
    rank = re.search(r">Rank</th><td>(\d+)\w*(?:\s*<span[^>]*>\(Top ([\d.]+%)\))?", page)
    profile = {
        "rank": int(rank[1]) if rank else None,
        "top": rank[2] if rank else None,
        "results": [
            {
                "time": h["EndTime"],
                "contest": h["StandingsUrl"].split("/")[2],
                "name": h["ContestName"],
                "place": h["Place"],
                "before": h["OldRating"],
                "rating": h["NewRating"],
            }
            for h in history
        ],
    }
    PROFILE.write_text(json.dumps(profile, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(len(history), "rated matches")


def main():
    update_problems()
    try:
        update_profile()
    except Exception as error:  # 個人頁改版或連不上時保留舊檔，不影響題目更新
        print(f"::warning::個人資料更新失敗：{error!r}")


if __name__ == "__main__":
    main()
