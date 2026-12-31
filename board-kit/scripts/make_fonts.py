"""重做 blog 版的英文和数字字体。换字重、加符号时才用，平时不用跑。中文用系统黑体，不在这里。

pip install fonttools brotli
python -X utf8 make_fonts.py

原字体是 IBM Plex（OFL 许可）。许可要求改过的版本不能再叫 Plex，所以这里改名叫 Board。
"""
import tempfile
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

OUT = Path(__file__).resolve().parent.parent / "assets" / "fonts"
BASE = "https://cdn.jsdelivr.net/npm/@ibm/"
SRC = {
    "sans": ("Board Sans", BASE + "plex-sans@2.0.0/fonts/complete/woff2/IBMPlexSans-%s.woff2"),
    "mono": ("Board Mono", BASE + "plex-mono@2.5.0/fonts/complete/woff2/IBMPlexMono-%s.woff2"),
}
CHARS = [*range(0x20, 0x7F), *range(0xA0, 0x100), 0x131, 0x152, 0x153, *range(0x2000, 0x2070), 0x20AC, 0x2122, *range(0x2190, 0x2194), 0x2212, 0x2215, 0x2248, 0x2260, 0x2264, 0x2265]

cache = Path(tempfile.gettempdir()) / "board-fonts"
cache.mkdir(exist_ok=True)
for key, (name, url) in SRC.items():
    for weight, n in (("Medium", 500), ("Bold", 700)):
        src = cache / f"{key}-{weight}.woff2"
        if not src.exists():
            src.write_bytes(urllib.request.urlopen(url % weight, timeout=120).read())
        font = TTFont(src)
        s = subset.Subsetter(subset.Options(name_IDs=[0, 1, 2, 4, 6, 13, 14], drop_tables=["meta", "DSIG"]))
        s.populate(unicodes=CHARS)
        s.subset(font)
        for r in list(font["name"].names):
            text = {1: name, 4: f"{name} {weight}", 6: f"{name.replace(' ', '')}-{weight}"}.get(r.nameID)
            if text:
                font["name"].setName(text, r.nameID, r.platformID, r.platEncID, r.langID)
        font.flavor = "woff2"
        to = OUT / f"board-{key}-{n}.woff2"
        font.save(to)
        print(f"{to.name}：{to.stat().st_size // 1024} KB")
