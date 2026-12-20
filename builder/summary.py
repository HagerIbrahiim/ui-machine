"""Join the Figma picture and the app picture, and print a short result.
usage: summary.py <report.json> <reference.png> <render.png> <out side-by-side.png> [<screen.json> <raw.json>]"""
import json, sys, os
from PIL import Image, ImageDraw, ImageFont
rep, ref, ren, out = sys.argv[1:5]
r = json.load(open(rep, encoding="utf-8"))
def flat(p):  # Figma pictures can be see-through: put them on white, or a 10% colour looks solid
    i = Image.open(p).convert("RGBA"); return Image.alpha_composite(Image.new("RGBA", i.size, "white"), i).convert("RGB")
pics = [flat(p) for p in (ref, ren) if os.path.exists(p)]
w = max(p.width for p in pics); pics = [p.resize((w, round(p.height * w / p.width))) for p in pics]
wide = w > max(p.height for p in pics); gap, top = 24, 58
size = (w + 2 * gap, sum(p.height + top + gap for p in pics)) if wide else (sum(p.width + gap for p in pics) + gap, max(p.height for p in pics) + top + gap)
img = Image.new("RGB", size, "#c8ccd2"); d = ImageDraw.Draw(img); x, y = gap, top
def font(size):
    for f in ("DejaVuSans-Bold.ttf", "common/src/main/res/font/english_semi_bold.otf", "arialbd.ttf"):
        try: return ImageFont.truetype(f, size)
        except OSError: pass
    return ImageFont.load_default()
LABELS = {"design": ("1. DESIGN in Figma (the original)", "#5b21b6"), "app": ("2. APP SCREEN built by the machine", "#166534")}
size_of_text = max(13, min(26, pics[0].width // 20)); f = font(size_of_text)
for name, p in zip(("design", "app") if len(pics) == 2 else ("app",), pics):
    text, colour = LABELS[name]
    d.rectangle((x, y - 44, x + p.width, y - 4), fill=colour); d.text((x + 10, y - 40 + (30 - size_of_text) // 2), text, fill="white", font=f); img.paste(p, (x, y))
    if wide: y += p.height + top + gap
    else: x += p.width + gap
img.save(out)
print("VERDICT:", r["verdict"], "-", r.get("headline"))
for x in r.get("deltas", []):
    print(f'- [{x["severity"]}] {x["nodeId"]} "{x.get("name")}" {x["field"]}: figma {json.dumps(x.get("expected"), ensure_ascii=False)} | app {json.dumps(x.get("actual"), ensure_ascii=False)}')

# The comparison tool does not compare icon sizes, so do it here.
if len(sys.argv) > 6:
    tags = {n["nodeId"]: n for n in json.load(open(sys.argv[6], encoding="utf-8"))["nodes"]}
    def icons(n):
        if n.get("hidden"): return
        if n.get("asset") and n.get("box"):
            w, h, got = n["box"]["w"], n["box"]["h"], tags.get(n["id"])
            if not got: print(f'- [check by eye] {n["id"]} "{n["name"]}" icon was not measured: figma {w} x {h}')
            elif abs(got["width"] - w) > 1 or abs(got["height"] - h) > 1:
                print(f'- [high] {n["id"]} "{n["name"]}" icon size: figma {w} x {h} | app {got["width"]:.1f} x {got["height"]:.1f}')
        for k in n.get("children") or []: icons(k)
    for n in json.load(open(sys.argv[5], encoding="utf-8"))["nodes"]: icons(n)
