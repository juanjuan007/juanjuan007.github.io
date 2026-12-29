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
        raise SystemExit("No contest data in this issue")
    request = json.loads(block[1])
    title = " ".join(str(request.get("title", "")).split())
    if not title or len(title) > 40:
        raise SystemExit("The name must be 1 to 40 characters long")
    return request.get("action"), title, request.get("items")


def check_items(items):
    data = json.loads(DATA.read_text("utf-8"))
    known = {row[0] for row in data["contests"]} | {row[0] for row in data["problems"]}
    if not isinstance(items, list) or not items:
        raise SystemExit("At least one contest or problem is required")
    unknown = [str(i) for i in items if not isinstance(i, str) or i not in known]
    if unknown:
        raise SystemExit("Not found: " + ", ".join(unknown))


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
        raise SystemExit("Unknown action")
    lines = ",\n".join(" " + json.dumps(c, ensure_ascii=False) for c in contests)
    CONTESTS.write_text(f"[\n{lines}\n]\n" if lines else "[]\n", encoding="utf-8")


if __name__ == "__main__":
    main()
