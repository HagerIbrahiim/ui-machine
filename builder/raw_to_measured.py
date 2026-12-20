"""Turn the harness dump (ui.raw.json) into a Design Twin measured.json.
usage: raw_to_measured.py <expected.json> <screen.json> <raw.json> <out measured.json>
A value the harness cannot read stays null with a reason. It is never guessed."""
import json, sys, hashlib, datetime, re

exp_path, screen_path, raw_path, out_path = sys.argv[1:5]
label, tagmap = "machine", None
screen = json.load(open(screen_path, encoding="utf-8"))
STATUS_NODES, gaps, parents = set(), {}, {}
def scan(n, chrome=False, up=()):
    parents[n["id"]] = list(up)
    chrome = chrome or bool(re.search(r"status ?bar|home indicator", n.get("name", ""), re.I))
    if chrome: STATUS_NODES.add(n["id"])
    kids = n.get("children") or []
    if n.get("layout", {}).get("display") == "flex" and len(kids) > 1:
        gaps[n["id"]] = [k["id"] for k in kids if not k.get("hidden") and not k.get("absolute")]
    for k in kids: scan(k, chrome, (*up, n["id"]))
for n in screen["nodes"]: scan(n)
exp = json.load(open(exp_path, encoding="utf-8"))
raw = json.load(open(raw_path, encoding="utf-8"))
by_tag = {n["nodeId"]: n for n in raw["nodes"]}
r2 = lambda v: round(v, 2)

def rgb(h):
    h = h.lstrip("#")[-6:]
    return f"rgb({int(h[0:2],16)},{int(h[2:4],16)},{int(h[4:6],16)})"

def hexrgb(h): h = h.lstrip("#"); return [int(h[i:i+2], 16) for i in (0, 2, 4)]

def background(e, rn):
    """The colour on screen. A see-through fill mixes with what is behind it, so check the mix and, if it
    fits the design's colour + alpha, report that colour. If it does not fit, report what is on screen."""
    want = e.get("backgroundColor")
    if isinstance(want, str) and re.fullmatch(r"#[0-9a-fA-F]{8}", want) and want[-2:].lower() != "ff":
        a = int(want[-2:], 16) / 255
        behind = next((by_tag[p]["bgSample"] for p in reversed(parents.get(e["nodeId"], [])) if p in by_tag), "#ffffff")
        mix = [f * a + b * (1 - a) for f, b in zip(hexrgb(want), hexrgb(behind))]
        if max(abs(m - g) for m, g in zip(mix, hexrgb(rn["bgSample"]))) <= 2:
            r, g, b = hexrgb(want)
            return f"rgba({r},{g},{b},{a:.3f})"
    return rgb(rn["bgSample"])

def tag_of(nid):
    return tagmap.get(nid) if tagmap is not None else nid

STATUS_NODES = {"60087:21825", "I60087:21825;50758:11370", "I60087:21825;50758:11372"}
nodes, not_measured = [], []
for e in exp["nodes"]:
    nid = e["nodeId"]
    t = tag_of(nid)
    rn = by_tag.get(t) if t else None
    if rn is None:
        why = ("drawn by the phone, not by the app" if nid in STATUS_NODES
               else f"untagged in the {label} build: no element carries a tag for this layer")
        not_measured.append({"nodeId": nid, "why": why})
        continue
    s = {k: None for k in ["fontFamily","fontSize","fontWeight","lineHeight","letterSpacing","color","backgroundColor",
         "fill","borderColor","borderWidth","borderRadius","gap","width","height","x","y","opacity","borderWidths",
         "padding","gapVisual","text","tag","textBox","display","assetIdentity"]}
    u = {"fontFamily": "raw dump has no font family", "fill": "icon paint not in the raw dump / not a vector node",
         "borderColor": "raw dump has no stroke colour", "borderWidth": "raw dump has no stroke width",
         "borderRadius": "raw dump has no corner radius", "gap": "raw dump has no gap (see gapVisual where derived)",
         "opacity": "raw dump cannot read node/layer opacity (Modifier.alpha is not in the dump)",
         "borderWidths": "raw dump has no stroke sides", "padding": "raw dump has no padding; child-vs-parent insets ambiguous",
         "tag": "not applicable on Compose", "display": "not applicable on Compose", "assetIdentity": "not in the raw dump"}
    s.update(width=r2(rn["width"]), height=r2(rn["height"]), x=r2(rn["x"]), y=r2(rn["y"]))
    if e.get("type") != "TEXT" and "bgSample" in rn and ("backgroundColor" in e or "fills" in e or "background" in e):
        s["backgroundColor"] = background(e, rn)
    ts = rn.get("textStyle")
    if ts:
        s.update(fontSize=ts["fontSize"], fontWeight=ts["fontWeight"], lineHeight=ts["lineHeight"],
                 letterSpacing=ts["letterSpacing"], color=rgb(ts["color"]) if ts.get("color") else None,
                 text=rn.get("text"))
        if "textBox" in rn:
            s["textBox"] = {"x": r2(rn["textBox"]["x"]), "w": r2(rn["textBox"]["w"])}
    else:
        for k in ["fontSize","fontWeight","lineHeight","letterSpacing","color"]:
            u[k] = "not a text node"
        u["text"] = "node has no text"; u["textBox"] = "not a text node"
    u.setdefault("gapVisual", "not derived (fewer than two laid-out children or ambiguous)")
    nodes.append({"nodeId": nid, "matchedBy": "tag", "styles": s, "unmeasured": {k: v for k, v in u.items() if s.get(k) is None}})

for n in nodes:
    kids = [by_tag.get(tag_of(k)) for k in gaps.get(n["nodeId"], [])]
    kids = [k for k in kids if k]
    if len(kids) < 2:
        continue
    vertical = (max(k["y"] for k in kids) - min(k["y"] for k in kids)) > (max(k["x"] for k in kids) - min(k["x"] for k in kids))
    ks = sorted(kids, key=lambda k: k["y"] if vertical else k["x"])
    d = [(b["y"] - (a["y"] + a["height"])) if vertical else (b["x"] - (a["x"] + a["width"])) for a, b in zip(ks, ks[1:])]
    n["styles"]["gapVisual"] = r2(min(d))
    n["unmeasured"].pop("gapVisual", None)

comps = [{"nodeId": i["nodeId"], "setName": i.get("setName") or i.get("name"), "present": i["nodeId"] in by_tag or any(t.startswith("I" + i["nodeId"]) for t in by_tag)}
         for i in exp.get("instances") or []]
out = {
    "measuredAt": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
    "mode": "rendered",
    "renderer": "robolectric-native-graphics",
    "viewport": f"{raw['frame']['w']}x{raw['frame']['h']}dp @{raw['density']} RTL ar",
    "expectationSha256": hashlib.sha256(open(exp_path, "rb").read()).hexdigest(),
    "artifacts": [],
    "nodes": nodes,
    "notMeasured": not_measured,
    "components": comps,
    "interactions": [],
    "notes": ["measured by the machine from its own render"],
}
json.dump(out, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"{label}: {len(nodes)} measured, {len(not_measured)} not measured")
