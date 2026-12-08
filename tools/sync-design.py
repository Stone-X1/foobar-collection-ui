#!/usr/bin/env python3
"""Update only the literal design token line in the local JS source."""
import json
import re
from pathlib import Path
skin=Path(__file__).resolve().parent.parent/"skin"
source=skin/"design.json"
target=skin/"js/lib/design.js"
if any(p.is_symlink() for p in [source,target,skin,target.parent]):
    raise SystemExit("Cannot sync design through symlink.")
tokens=json.loads(source.read_text(encoding="utf-8"))
if not {"font","color","type"} <= set(tokens):
    raise SystemExit("Missing required design token groups.")
raw=target.read_text(encoding="utf-8")
replacement=f"const D = {json.dumps(tokens,ensure_ascii=False,sort_keys=False)};"
new,count=re.subn(r"(?m)^const D = [^\n]+;$",lambda _:replacement,raw)
if count!=1:
    raise SystemExit("Expected exactly one design token declaration.")
if json.loads(re.search(r"(?m)^const D = ([^\n]+);$",raw)[1])==tokens:
    print("Design tokens already match.")
else:
    target.write_text(new,encoding="utf-8")
    print("Updated skin/js/lib/design.js only.")
