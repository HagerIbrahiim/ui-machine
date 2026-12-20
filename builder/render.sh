#!/bin/bash
# Build, draw the screen, measure it, compare with Figma. Prints the differences. Takes no arguments.
set -o pipefail
cd /work/repo || exit 1
. /work/job.env                     # UI_MODULE, SCREEN, REF, OUT
export UI_MODULE RENDER_OUT="$OUT" RENDER_JAVA="$(ls -d /usr/lib/jvm/*21* | head -1)/bin/java"
export GRADLE_USER_HOME=/work/gradle GRADLE_RO_DEP_CACHE=/ro
unset CLAUDE_CODE_OAUTH_TOKEN
mkdir -p "$OUT"; for f in ui.render.png ui.raw.json measured.json report.txt; do [ -e "$OUT/$f" ] && mv "$OUT/$f" "$OUT/old.$f"; done
bash gradlew -I /machine/ui.init.gradle ":$UI_MODULE:testStgDebugUnitTest" --tests '*UiRenderTest' --rerun --max-workers=2 --console=plain > "$OUT/gradle.log" 2>&1
if [ $? != 0 ] || [ ! -f "$OUT/ui.raw.json" ]; then
  X=$(ls "$UI_MODULE"/build/test-results/testStgDebugUnitTest/*UiRenderTest.xml 2>/dev/null | head -1)
  if grep -q 'UiRenderTest > draw FAILED' "$OUT/gradle.log" && [ -f "$X" ]; then
    echo "DRAWING FAILED (the project builds, but the screen could not be drawn)"; grep -m1 -A12 '<failure' "$X" | cut -c1-300
  else
    echo "BUILD FAILED"; grep -E '^e: |error:|FAILED|Caused by' "$OUT/gradle.log" | head -40; grep -A8 'What went wrong' "$OUT/gradle.log"
  fi
  exit 1
fi
V="bun --no-install --no-env-file /machine/plugin/scripts/verify-screen.js"
$V --expect "$SCREEN" > "$OUT/expect.log" 2>&1 || { cat "$OUT/expect.log"; exit 1; }
E=$(ls -t design/verify/*.expected.json | head -1); M="${E%.expected.json}.measured.json"
/usr/bin/python3 /machine/raw_to_measured.py "$E" "$SCREEN" "$OUT/ui.raw.json" "$M" || exit 1
$V --compare "$E" "$M" > "$OUT/compare.log" 2>&1
R="${E%.expected.json}.report.json"; [ -f "$R" ] || { cat "$OUT/compare.log"; exit 1; }
cp "$R" "$OUT/report.json"
/usr/bin/python3 /machine/summary.py "$R" "$REF" "$OUT/ui.render.png" "$OUT/side-by-side.png" "$SCREEN" "$OUT/ui.raw.json" | tee "$OUT/report.txt"
echo "Pictures: $OUT/ui.render.png  $OUT/side-by-side.png"
