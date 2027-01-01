"""Marks each page's js and css links with a short code made from the file's contents.

Browsers keep files for a while. Without the code, someone can get new pages with
old scripts, and the page breaks. Run this after changing anything in js/ or css/:

    python3 tools/stamp.py

With --check it changes nothing, and fails if a page is out of date.
TickDuel has its own pages and isn't touched.
"""
import hashlib
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parent.parent
link = re.compile(r'((?:src|href)=")((?:js|css)/[^"?]+)(?:\?v=\w+)?(")')


def stamp(found):
    code = hashlib.sha256((root / found[2]).read_bytes()).hexdigest()[:8]
    return f"{found[1]}{found[2]}?v={code}{found[3]}"


old = []
for page in sorted(root.glob("[!.]*.html")):
    before = page.read_bytes().decode("utf-8")
    after = link.sub(stamp, before)
    if after != before:
        old.append(page.name)
        if "--check" not in sys.argv:
            page.write_bytes(after.encode("utf-8"))
print("Out of date:" if "--check" in sys.argv and old else "Updated:" if old else "All pages are up to date.", ", ".join(old))
sys.exit("--check" in sys.argv and bool(old))
