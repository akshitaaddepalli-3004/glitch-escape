#!/usr/bin/env python3
"""Bump the game's version number so players get your latest changes.

Run this after you change any game file and before you push:

    python3 scripts/bump_version.py

It raises the number by one everywhere it appears:
  - the ?v= numbers on the stylesheet and scripts in index.html
  - VERSION and the file list in sw.js (the offline cache)

Installed and returning players then download the new files the next time
they open the game online, instead of using their saved copy.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
SW = ROOT / "sw.js"


def main():
    sw = SW.read_text(encoding="utf-8")
    match = re.search(r"const VERSION = 'glitch-escape-v(\d+)';", sw)
    if not match:
        sys.exit("Could not find VERSION in sw.js. Nothing was changed.")
    old = int(match.group(1))
    new = old + 1

    index = INDEX.read_text(encoding="utf-8")
    index_new, n_index = re.subn(r"\?v=\d+", f"?v={new}", index)
    sw_new = sw.replace(match.group(0), f"const VERSION = 'glitch-escape-v{new}';")
    sw_new, n_sw = re.subn(r"\?v=\d+", f"?v={new}", sw_new)

    if n_index == 0:
        sys.exit("Could not find any ?v= numbers in index.html. Nothing was changed.")

    INDEX.write_text(index_new, encoding="utf-8")
    SW.write_text(sw_new, encoding="utf-8")
    print(f"Version {old} -> {new}")
    print(f"  index.html: {n_index} file links updated")
    print(f"  sw.js: VERSION and {n_sw} cached files updated")
    print("Now commit and push your changes.")


if __name__ == "__main__":
    main()
