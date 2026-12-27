"""依照 issue 內容，加入或移除 _data/atcoder_contests.json 裡的自訂 contest。

issue 由 /problem-solving/atcoder/ 產生，內文有一段 JSON：
{"action": "add" 或 "remove", "title": "名稱", "items": ["比賽或題目 id", ...]}
"""
import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTESTS = ROOT / "_data" / "atcoder_contests.json"
DATA = ROOT / "assets" / "atcoder-data.json"


def parse(body):
    block = re.search(r"```json\s*(.*?)\s*```", body, re.S)
    if not block:
        raise SystemExit("issue 裡找不到 contest 資料")
    request = json.loads(block[1])
    title = " ".join(str(request.get("title", "")).split())
    if not title or len(title) > 40:
        raise SystemExit("名稱要在 1 到 40 個字之間")
    return request.get("action"), title, request.get("items")


def check_items(items):
    data = json.loads(DATA.read_text("utf-8"))
    known = {row[0] for row in data["contests"]} | {row[0] for row in data["problems"]}
    if not isinstance(items, list) or not items:
        raise SystemExit("至少要有一個比賽或題目")
    unknown = [str(i) for i in items if not isinstance(i, str) or i not in known]
    if unknown:
        raise SystemExit("找不到：" + "、".join(unknown))


def main():
    action, title, items = parse(os.environ["ISSUE_BODY"])
    contests = json.loads(CONTESTS.read_text("utf-8"))
    names = [c["title"] for c in contests]
    if action == "add":
        check_items(items)
        entry = {"title": title, "items": items}
        if title in names:
            contests[names.index(title)] = entry
        else:
            contests.append(entry)
    elif action == "remove":
        contests = [c for c in contests if c["title"] != title]
    else:
        raise SystemExit("不認得的動作")
    lines = ",\n".join(" " + json.dumps(c, ensure_ascii=False) for c in contests)
    CONTESTS.write_text(f"[\n{lines}\n]\n" if lines else "[]\n", encoding="utf-8")


if __name__ == "__main__":
    main()
