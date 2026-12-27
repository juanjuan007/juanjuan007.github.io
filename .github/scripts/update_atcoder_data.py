"""把 AtCoder Problems (kenkoooo) 的題目資料整理成網站用的 assets/atcoder-data.json。

瀏覽器無法跨網域讀取 kenkoooo 的這些靜態檔（沒有 CORS 標頭），所以存一份在自己的網站。
"""
import gzip
import json
import time
import urllib.request
from pathlib import Path

RESOURCES = "https://kenkoooo.com/atcoder/resources/"
OUTPUT = Path(__file__).resolve().parents[2] / "assets" / "atcoder-data.json"


def fetch(name):
    request = urllib.request.Request(
        RESOURCES + name,
        headers={"Accept-Encoding": "gzip", "User-Agent": "atcoder-table-updater"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        body = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            body = gzip.decompress(body)
    time.sleep(1)
    return json.loads(body)


def dump(rows):
    # 一列一筆，更新時的 git diff 才會小
    return "[\n" + ",\n".join(
        json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]"


def main():
    contests = fetch("contests.json")
    problems = fetch("problems.json")
    pairs = fetch("contest-problem.json")
    models = fetch("problem-models.json")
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
    print(len(contest_rows), "contests,", len(problem_rows), "problems")


if __name__ == "__main__":
    main()
