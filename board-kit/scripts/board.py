"""把共用样式放进单文件看板，并检查页面有没有偏离规范。只用标准库。

python -X utf8 board.py sync  页面.html [...]   把页面里标记之间的内容换成最新的共用样式
python -X utf8 board.py check [页面.html ...]   查两套样式自己的对比度；给了页面再查是否过期、私写颜色、用了没定义的变量

用哪一套看页面里的开始标记：“board-style start：”是内部看板（board.css），“board-style start blog：”是 juiceless.cn 公开看板（blog.css）。
blog 版还要字体文件，sync 会放到页面旁边的 fonts/ 里，发布时要一起带上。
页面里有“board-style charts start”标记的，sync 和 check 也管画图代码 blog-charts.js；不画图的页面不用放。
页面里引用了 views.js（浏览量脚标）的，sync 和 check 也管页面旁边的 views.js 和 goatcounter.js。
"""
import re
import shutil
import sys
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / "assets"
FILES = {k: f for k, f in {"": "board.css", " blog": "blog.css"}.items() if (ASSETS / f).is_file()}  # blog 仓库里的那份只有 blog.css
FONTS = sorted((ASSETS / "fonts").iterdir())  # 字体和许可证
VIEWS = sorted((ASSETS / "views").iterdir())  # 浏览量脚标：views.js 和 GoatCounter 官方脚本
START, END = "/* board-style start%s：共用样式，不要手改，用 board.py sync 更新 */", "/* board-style end */"
BLOCK = re.compile(re.escape(START).replace("%s", "( blog)?") + r".*?" + re.escape(END), re.S)
CHART_START, CHART_END = "/* board-style charts start：画图代码，不要手改，用 board.py sync 更新 */", "/* board-style charts end */"
CHARTS = re.compile(re.escape(CHART_START) + r".*?" + re.escape(CHART_END), re.S)
COLOR = re.compile(r"#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b(?!\w)|\b(?:rgb|hsl)a?\([^)]*\)")


def read(p):
    # newline="" 保住原来的换行符，别把整个文件改成另一种
    with open(p, encoding="utf-8", newline="") as f:
        return f.read()


def block(kind, nl):
    return (START % kind + "\n" + (ASSETS / FILES[kind]).read_text("utf-8").strip() + "\n" + END).replace("\n", nl)


def charts(nl):
    return (CHART_START + "\n" + (ASSETS / "blog-charts.js").read_text("utf-8").strip() + "\n" + CHART_END).replace("\n", nl)


def bad_marks(text):
    """标记不成对、写反了、不在同一个标签里，就不能替换：会把中间的正文一起删掉。没问题返回空。"""
    hint = START % (" blog" if "" not in FILES else "")
    for name, starts, end, tag in (("样式", [START % k for k in ("", " blog")], END, "style"), ("画图代码", [CHART_START], CHART_END, "script")):
        n, m = sum(text.count(s) for s in starts), text.count(end)
        if n == m == 0 and tag == "script":
            continue
        if n != 1 or m != 1:
            return f"{name}的标记要正好一对，现在开始 {n} 个、结束 {m} 个" + (f"。在 <style> 开头加这两行（公开看板用 start blog）：\n  {hint}\n  {END}" if tag == "style" else "")
        i, j = next(text.index(s) for s in starts if s in text), text.index(end)
        if i <= j and not (BLOCK if tag == "style" else CHARTS).search(text):
            return f"{name}的标记不完整，两行中间要换行"
        if i > j or "-->" in text[i:j] or text.rfind("<!--", 0, i) > text.rfind("-->", 0, i) or re.search(rf"</{tag}\b", text[i:j], re.I) or text.rfind(f"<{tag}", 0, i) <= text.rfind(f"</{tag}", 0, i):
            return f"{name}的开始和结束标记要在同一个 <{tag}> 里，开始在前"
    kind = " blog" if START % " blog" in text else ""
    return "" if kind in FILES else f"这里只有 {'、'.join(FILES.values())}，把开始标记换成：\n  {hint}"


def missing_files(p, text):
    m = BLOCK.search(text)
    here = Path(p).resolve().parent
    need = [(f, here / "fonts" / f.name) for f in FONTS if m[1]] + [(f, here / f.name) for f in VIEWS if 'src="views.js"' in text]
    # 换行符不算差别：git 在 Windows 上会改
    return [(f, to) for f, to in need if not (to.is_file() and to.read_bytes().replace(b"\r\n", b"\n") == f.read_bytes().replace(b"\r\n", b"\n"))]


def newline(text):
    return "\r\n" if "\r\n" in text else "\n"


def sync(p):
    old = read(p)
    if err := bad_marks(old):
        return err
    for f, to in missing_files(p, old):  # 别人的许可证不能盖掉
        if f.name == "LICENSE.txt" and to.is_file():
            return f"{to} 是另一套字体的许可证，先把那套字体挪到别的文件夹"
    new = BLOCK.sub(lambda m: block(m[1] or "", newline(old)), old)
    new = CHARTS.sub(lambda m: charts(newline(old)), new)
    for f, to in missing_files(p, old):
        to.parent.mkdir(exist_ok=True)
        shutil.copyfile(f, to)
        print(f"{to}：已放好")
    if new != old:
        with open(p, "w", encoding="utf-8", newline="") as f:
            f.write(new)
    print(f"{p}：{'已更新' if new != old else '本来就是最新'}")


def lum(h):
    h = h.lstrip("#")
    h = "".join(c * 2 for c in h) if len(h) == 3 else h
    v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    v = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in v]
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]


def contrast(a, b):
    a, b = sorted((lum(a), lum(b)), reverse=True)
    return (a + .05) / (b + .05)


def check_css(kind):
    css, bad = (ASSETS / FILES[kind]).read_text("utf-8"), []
    sets = [dict(re.findall(r"--([\w-]+):([^;}]+)", m)) for m in re.findall(r":root[^{]*\{([^}]*)\}", css)]
    if kind:  # blog 版只有深色；后面的 :root 是窄屏尺寸
        themes = [("深色", sets[0])]
    elif len(sets) != 3:
        return [f"应有 3 组变量（浅色、跟随系统的深色、指定深色），实际 {len(sets)} 组"]
    else:
        light, auto, dark = sets
        if auto != dark:
            bad.append("两份深色变量不一致：" + "、".join(k for k in {*auto, *dark} if auto.get(k) != dark.get(k)))
        themes = [("浅色", light), ("深色", {**light, **dark})]
    for name, t in themes:
        pairs = [(i, b) for i in ("ink", "ink2", "good-ink", "warn-ink", "crit-ink") for b in ("surface", "page")]
        pairs += [("ink2", "shade"), ("ink", "shade")] + [(f"{k}-ink", f"{k}-bg") for k in ("good", "warn", "crit")]
        for i, b in pairs:
            r = contrast(t[i], t[b])
            if r < 4.5:
                bad.append(f"{name}：--{i} 写在 --{b} 上对比度 {r:.2f}，要 4.5 以上")
    return bad


def check_page(p):
    text, bad = read(p), []
    m = list(BLOCK.finditer(text))
    if err := bad_marks(text):
        return [err]
    if 'src="/views.js"' in text:
        bad.append('views.js 要写相对路径 src="views.js"')
    if m[0][0] != block(m[0][1] or "", newline(text)):
        bad.append("共用样式不是最新，运行 sync")
    if files := missing_files(p, text):
        bad.append("页面旁边缺文件或不是最新：" + "、".join(f.name for f, _ in files) + "，运行 sync")
    c = CHARTS.findall(text)
    if len(c) > 1 or text.count(CHART_START) != len(c):
        bad.append("画图代码的标记要正好一对")
    elif c and c[0] != charts(newline(text)):
        bad.append("画图代码不是最新，运行 sync")
    elif not c and "data-chart=" in text and m[0][1]:
        bad.append("有 data-chart 的图，但没放画图代码的标记")
    blank = lambda b: "\n" * b.group().count("\n")
    rest = CHARTS.sub(blank, BLOCK.sub(blank, text))
    for n, line in enumerate(rest.splitlines(), 1):
        for c in COLOR.findall(re.sub(r'(?:href|src|id|for)="[^"]*"|&#\w+;', "", line)):
            bad.append(f"第 {n} 行私写颜色 {c}，换成变量")
    known = set(re.findall(r"--([\w-]+)\s*:", text))
    for v in sorted(set(re.findall(r"var\(--([\w-]+)\s*[,)]", rest)) - known):
        bad.append(f"用了没定义的变量 --{v}")
    return bad


def main(argv):
    if not argv or argv[0] not in ("sync", "check") or (argv[0] == "sync" and len(argv) < 2):
        print(__doc__)
        return 2
    failed = False
    if argv[0] == "sync":
        for p in argv[1:]:
            if err := sync(p):
                print(f"{p}：{err}")
                failed = True
        return int(failed)
    for name, bad in [(f, check_css(k)) for k, f in FILES.items()] + [(p, check_page(p)) for p in argv[1:]]:
        print(f"{name}：{'通过' if not bad else ''}", *bad, sep="\n  " if bad else "")
        failed |= bool(bad)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
