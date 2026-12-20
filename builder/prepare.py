"""Pick the pulled screen and write the render test for it.
usage: prepare.py <project root> <figma node id>   prints: <screen.json> <reference.png>"""
import json, glob, os, sys, re
root, node = sys.argv[1], sys.argv[2].replace("-", ":")
files = glob.glob(f"{root}/design/export/pages/**/*__{node.replace(':', '_')}.json", recursive=True)
if len(files) != 1: sys.exit(f"expected one screen file for {node}, found {len(files)}")
frame = json.load(open(files[0], encoding="utf-8"))["nodes"][0]
w, h, status = round(frame["box"]["w"]), round(frame["box"]["h"]), 0
def scan(n):
    global status
    if re.search(r"status ?bar", n.get("name", ""), re.I) and not n.get("hidden"): status = max(status, round(n["box"]["h"]))
    for k in n.get("children") or []: scan(k)
scan(frame)
os.makedirs(f"{root}/design/render", exist_ok=True)
open(f"{root}/design/render/UiRenderTest.kt", "w", encoding="utf-8").write(f'''package com.trianglz.designtwin

import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

// Written by the machine. Change only the line marked CALL (and add its import).
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "ar-w{max(360, w)}dp-h{max(800, h)}dp-440dpi", application = android.app.Application::class)
class UiRenderTest : DesignTwinHarness() {{
    @Test
    fun draw() = renderUi(frameW = {w}, frameH = {h}, statusBarDp = {status}) {{
        androidx.compose.material.Text("placeholder") // CALL: the preview sample composable
    }}
}}
''')
print(files[0]); print((glob.glob(f"{root}/design/export/assets/{node.replace(':', '_')}_ref.png") or ["none"])[0])
