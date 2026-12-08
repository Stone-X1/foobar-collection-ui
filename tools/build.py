#!/usr/bin/env python3
"""Build a deterministic, text-only Collection skin ZIP. No install step."""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
import re
import zipfile

ROOT=Path(__file__).resolve().parent.parent
SKIN=ROOT/"skin"
NAME="Collection - 0.1.0"
ALLOW=(
    "design.json", "foo_ui_panels.ini", "main.txt",
    "js/browser.js", "js/now_playing.js",
    "js/lib/design.js", "js/lib/interaction.js", "js/lib/typesetting.js",
    "js/lib/collection-grouping.js",
)
DENIED=re.compile(r"(?im)(?:/Users/|/home/|/Volumes/|/private/var/|file:/|https?://|[A-Z]:[\\\\](?:Users|Music)|/Music/Collection|[\w.%+\-]+@[\w.\-]+\.[a-z]{2,})")

def ensure_clean():
    found=tuple(SKIN.rglob("*"))
    if any(p.is_symlink() for p in found):
        raise SystemExit("Skin contains a symlink; refusing to package.")
    present={p.relative_to(SKIN).as_posix() for p in found if p.is_file()}
    if present!=set(ALLOW):
        raise SystemExit(f"Skin paths are not the allow-list; extra {sorted(present-set(ALLOW))}, missing {sorted(set(ALLOW)-present)}.")
    data={name:(SKIN/name).read_bytes() for name in sorted(ALLOW)}
    text={name:raw.decode("utf-8",errors="strict") for name,raw in data.items()}
    for name,raw in data.items():
        if b"\0" in raw or DENIED.search(text[name]):
            raise SystemExit(f"Non-text or private/external reference in {name}; refusing build.")
    if "Preview grouping: use metadata only. No external data and no local exceptions." not in text["js/lib/collection-grouping.js"]:
        raise SystemExit("The grouping file is not marked as the generic implementation.")
    referenced=set()
    for name,s in text.items():
        refs=re.findall(r"""include\(['"]([^'"]+)['"]\)""",s) if name.endswith(".js") else []
        for ref in refs:
            target=(PurePosixPath(name).parent / ref).as_posix()
            if target not in data:
                raise SystemExit(f"{name}: include not in the allow-list: {ref}")
            referenced.add(target)
    if referenced!={name for name in data if name.startswith("js/lib/")}:
        raise SystemExit(f"Unexpected unused library files: {sorted(set(ALLOW)&{x for x in ALLOW if x.startswith('js/lib/')}-referenced)}.")
    raw_tokens=re.search(r"(?m)^const D = ([^\n]+);$",text["js/lib/design.js"])
    if raw_tokens is None or json.loads(raw_tokens[1])!=json.loads(text["design.json"]):
        raise SystemExit("design.json and JavaScript tokens differ. Run npm run sync-design.")
    return data

def pack(data):
    stream=BytesIO()
    with zipfile.ZipFile(stream,"w",zipfile.ZIP_STORED) as z:
        for name,raw in data.items():
            info=zipfile.ZipInfo(f"{NAME}/{name}",(2000,1,1,0,0,0))
            info.create_system=3
            info.external_attr=0o100644<<16
            z.writestr(info,raw)
    return stream.getvalue()

def main():
    data=ensure_clean()
    license_file=ROOT/"LICENSE"
    if license_file.is_symlink() or not license_file.is_file():
        raise SystemExit("The archive requires its MIT LICENSE.")
    data["LICENSE"]=license_file.read_bytes()
    archive=pack(data)
    assert archive==pack(data)
    with zipfile.ZipFile(BytesIO(archive)) as z:
        assert z.testzip() is None
        assert z.namelist()==[f"{NAME}/{name}" for name in data]
        assert all(z.read(f"{NAME}/{name}")==raw for name,raw in data.items())
    dst=ROOT/"dist"
    if dst.is_symlink():
        raise SystemExit("dist may not be a symlink.")
    dst.mkdir(exist_ok=True)
    out=dst/"Collection-0.1.0-skin.zip"
    receipt=dst/"build-receipt.json"
    if out.is_symlink() or receipt.is_symlink():
        raise SystemExit("Output may not be a symlink.")
    out.write_bytes(archive)
    receipt.write_text(json.dumps({"archive":out.name,"sha256":sha256(archive).hexdigest(),
        "members":{name:sha256(raw).hexdigest() for name,raw in data.items()}},indent=2)+"\n",encoding="utf-8")
    print(f"{out.relative_to(ROOT)}; {len(data)} text files; sha256 {sha256(archive).hexdigest()}")

if __name__=="__main__":
    main()
