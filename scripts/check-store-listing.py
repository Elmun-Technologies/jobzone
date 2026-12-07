#!/usr/bin/env python3
"""Checks docs/store/listing.md against the stores' character limits.

Each field heading carries its limit as "(≤ N)"; the text is the fenced
block under it. Exit code 1 if any block is over its limit.
"""
import pathlib
import re
import sys

path = pathlib.Path(__file__).resolve().parent.parent / "docs/store/listing.md"
text = path.read_text(encoding="utf-8")

over = 0
checked = 0
locale = "?"
for match in re.finditer(
    r"^## ([^\n]+)$|^### ([^\n]+?)\(≤ (\d+)[^)]*\)\s*```\n(.*?)\n```",
    text,
    flags=re.M | re.S,
):
    if match.group(1):
        locale = match.group(1).strip()
        continue
    field, limit, body = match.group(2).strip(), int(match.group(3)), match.group(4)
    checked += 1
    n = len(body)
    flag = "OK " if n <= limit else "OVER"
    if n > limit:
        over += 1
    if "keywords" in field and ", " in body:
        print(f"  {locale} · {field}: drop the spaces after commas")
        over += 1
    print(f"{flag} {n:>5}/{limit:<5} {locale} · {field}")

print(f"\n{checked} fields checked, {over} over the limit")
sys.exit(1 if over or not checked else 0)
