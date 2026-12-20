#!/bin/bash
# One job: branch -> design -> code -> check -> push to the same branch.
umask 000
B=$1; SHA=$2; REPO=${REPO_URL:-/repo.git}; ID=$(date +%Y%m%d-%H%M%S); J=/jobs/$ID; W=/work/repo
START=$(date +%s); mkdir -p "$J/render"; exec > >(tee -a "$J/job.log") 2>&1
step(){ echo "$(date +%T) [$B] $*"; echo "$*" > "$J/step"; }

[ -d $W/.git ] || git clone -q --single-branch --branch "$B" "$REPO" $W || exit 1
# The saved copy may still point at an older repo. Fetch only this branch: the real repo has over 1,400.
cd $W && git remote set-url origin "$REPO" && git fetch -q origin "+refs/heads/$B:refs/remotes/origin/$B" || exit 1
[ "$(git log -1 --format=%an "$SHA")" = ui-machine ] && { step "my own commit, nothing to do"; exit 0; }
git show --name-only --format= "$SHA" | grep -qx ui-request.json || { step "no new ui-request.json, nothing to do"; exit 0; }
[ -d design ] && mv design "$J/previous-design"
git add -A; git stash -q 2>/dev/null; git checkout -q -f -B "$B" "$SHA" || exit 1
grep -qx '/design/' .git/info/exclude || printf '/design/\n/local.properties\n' >> .git/info/exclude

NAME=$(jq -r '.name // "Screen"' ui-request.json); URL=$(jq -r '.figma // ""' ui-request.json); NOTES=$(jq -r '.notes // "none"' ui-request.json)
MODULE=$(jq -r '.module // "common"' ui-request.json); SLUG=$(echo "$NAME" | tr -cs 'A-Za-z0-9' '-' | sed 's/^-*//;s/-*$//'); RD="ui-report/$SLUG"

publish(){ # $1 = result line
  mv ui-request.json "$J/ui-request.json"
  git add -A -- . ; git commit -q -m "UI: $NAME (from Figma)" -m "Built by the UI machine. $1" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  mkdir -p "$RD"; [ -f "$J/render/side-by-side.png" ] && cp "$J/render/side-by-side.png" "$RD/"
  { echo "# $NAME"; echo; echo "**Result:** $1"; echo; echo "- Figma: $URL"; echo "- Time: $(( ($(date +%s)-START)/60 )) minutes"; echo
    [ -f "$RD/side-by-side.png" ] && printf '![Figma and app](side-by-side.png)\n\n'
    [ -s "$J/claude.md" ] && { echo "## Notes from Claude"; echo; cat "$J/claude.md"; echo; }
    [ -s "$J/render/report.txt" ] && { echo "## Measured again by the script, not by Claude"; echo; echo '```'; cat "$J/render/report.txt"; echo '```'; echo; }
    R=$(git diff --name-only "$SHA" HEAD | grep -E '\.gradle$|^config/|^signing/|^gradle'); [ -n "$R" ] && printf '## ⚠️ Look at these first (files the machine should not touch)\n\n%s\n' "$R"; } > "$RD/REPORT.md"
  git add -A -- "$RD"; git commit -q -m "UI report: $NAME" -m "Delete this folder before merging." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  git push -q origin "HEAD:refs/heads/$B" && step "pushed: $1"; }
stop(){ step "STOPPED: $1"; publish "❌ stopped: $1"; exit 1; }

step "started"
KEY=$(echo "$URL" | sed -nE 's#.*/(design|file)/([A-Za-z0-9]+).*#\2#p'); NODE=$(echo "$URL" | sed -nE 's#.*node-id=([0-9]+)(-|%3A|:)([0-9]+).*#\1:\3#p')
[ -n "$NODE" ] || stop "the Figma link has no node-id. Copy the link of one frame."
[ "$KEY" = "$(echo "$FIGMA_FILE_URL" | sed -nE 's#.*/(design|file)/([A-Za-z0-9]+).*#\2#p')" ] || stop "this link is from another Figma file than the one the machine has open."

step "pulling the design"
echo "$URL" > "$J/pull.tmp"; mv "$J/pull.tmp" "$J/pull.request"
for i in $(seq 240); do [ -f "$J/pull.done" ] || [ -f "$J/pull.failed" ] && break; sleep 5; done
[ -f "$J/pull.done" ] || stop "the design could not be pulled from Figma. $(tail -2 "$J/pull.log" 2>/dev/null | tr '\n' ' ')"
cp -r "$J/out/design" design; echo '{"profile":"android-compose","detectedFrom":"Compose in build.gradle"}' > design/target.json
mapfile -t P < <(/usr/bin/python3 /machine/prepare.py . "$NODE"); SCREEN=${P[0]#./}; REF=${P[1]#./}
[ -f "$SCREEN" ] || stop "the pulled design has no file for node $NODE."
printf 'UI_MODULE=%q\nSCREEN=%q\nREF=%q\nOUT=%q\n' "$MODULE" "$SCREEN" "$REF" "$J/render" > /work/job.env
grep -v '^sdk.dir' /secrets/local.properties > local.properties; printf '\nsdk.dir=%s\n' "${ANDROID_HOME:-/home/circleci/android-sdk}" >> local.properties
mkdir -p /work/gradle; printf 'org.gradle.jvmargs=-Xmx4g\nkotlin.compiler.execution.strategy=in-process\norg.gradle.daemon.idletimeout=1200000\n' > /work/gradle/gradle.properties

step "first build (checks that the project builds before any change)"
bash /machine/render.sh > "$J/first-build.txt"; grep -q '^VERDICT' "$J/first-build.txt" || stop "the check before any change failed. $(head -3 "$J/first-build.txt" | tr '\n' ' ')"

step "Claude is writing the UI"
python3 - "$NAME" "$MODULE" "$SCREEN" "$REF" "$NOTES" > "$J/prompt.md" <<'PY'
import sys
t=open('/machine/PROMPT.md',encoding='utf-8').read()
for k,v in zip(('NAME','MODULE','SCREEN','REF','NOTES'),sys.argv[1:]): t=t.replace('{{'+k+'}}',v)
print(t)
PY
CLAUDE_CODE_OAUTH_TOKEN="$(tr -d '\r\n' < /secrets/claude-token)" BASH_DEFAULT_TIMEOUT_MS=1800000 BASH_MAX_TIMEOUT_MS=1800000 DISABLE_AUTOUPDATER=1 \
timeout 5400 claude -p --output-format stream-json --verbose --permission-mode acceptEdits --add-dir /machine --add-dir "$J/render" \
  --allowedTools "Read" "Glob" "Grep" "Edit" "Write" "Skill" "Bash(bash /machine/render.sh)" "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)" \
  --disallowedTools "Read(/local.properties)" "Read(/config/**)" "Read(/signing/**)" "Read(//secrets/**)" "Edit(/design/verify/**)" "Edit(/design/export/**)" "WebFetch" "WebSearch" "Agent" "AskUserQuestion" \
  < "$J/prompt.md" > "$J/claude.jsonl" 2> "$J/claude.err"
RC=$?; grep '"type":"result"' "$J/claude.jsonl" | tail -1 | jq -r '.result // empty' > "$J/claude.md"
[ $RC = 0 ] || { [ -n "$(git status --porcelain)" ] || stop "Claude stopped (code $RC). $(tail -1 "$J/claude.err" | cut -c1-200)"; }

step "checking the result again without Claude"
bash /machine/render.sh > "$J/final-check.txt"; V=$(grep -m1 '^VERDICT' "$J/final-check.txt")
[ -n "$V" ] || stop "the final check failed. $(head -4 "$J/final-check.txt" | tr '\n' ' ')"
publish "${V#VERDICT: }"
