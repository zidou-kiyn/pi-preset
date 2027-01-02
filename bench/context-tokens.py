"""Estimate visible content, not provider billing. Pipe context.mjs JSONL to stdin."""
import json
import re
import sys
from pathlib import Path

import tiktoken

enc = tiktoken.get_encoding("o200k_base")
root = Path(__file__).resolve().parent.parent


def count(text):
    return len(enc.encode_ordinary(text))


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def content(message):
    body = message.get("content", "")
    return body if isinstance(body, str) else "".join(part["text"] for part in body)


def measure(row):
    tools = list(row.get("tools", []))
    system = row.get("instructions", "")
    user = []
    results = []
    for item in row["input"]:
        tools.extend(item.get("tools", []))
        if item.get("role") in ("developer", "system"):
            system += content(item)
        elif item.get("role") == "user":
            user.append(count(content(item)))
        elif item.get("type") == "function_call_output":
            results.append(count(content({"content": item["output"]})))
    return {
        "system": count(system),
        "tools": count(compact(tools)),
        "total": count(system) + count(compact(tools)),
        "declarations": {t["name"]: count(compact(t)) for t in tools},
        "user": user,
        "results": results,
        "index": {name: count(block) for block, name in re.findall(
            r"(  <skill>\n    <name>([^<]+)</name>.*?</skill>\n)", system, re.S)},
    }


rows = {row["label"]: measure(row) for row in map(json.loads, sys.stdin)}
skills = {}
for file in sorted((root / "skills-store").glob("*/*/SKILL.md")):
    name = file.parent.name
    activated = rows.get("skill:" + name)
    skills[name] = {
        "default": rows["full"]["index"].get(name, 0),
        "file": count(file.read_text(encoding="utf-8")),
        "command": sum(activated["user"]) - sum(rows["full"]["user"]) if activated else None,
    }
    if not activated:
        raise ValueError(f"Missing capture for {name}")
print(json.dumps({"profiles": rows, "skills": skills}, ensure_ascii=False, indent=2))
