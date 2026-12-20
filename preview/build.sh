#!/bin/bash
# Runs inside the builder. usage: build.sh <branch> <full name of the sample composable> <width dp> <module>
set -e
B=$1; CALL=$2; W=$3; export UI_MODULE=$4 GRADLE_USER_HOME=/work/gradle GRADLE_RO_DEP_CACHE=/ro
[ -d /work/preview/.git ] || git clone -q --no-checkout /work/repo /work/preview
cd /work/preview; git fetch -q /repo.git "refs/heads/$B"; git checkout -q -f --detach FETCH_HEAD; git log -1 --format='building %h %s'
grep -v '^sdk.dir' /secrets/local.properties > local.properties; printf '\nsdk.dir=%s\n' "${ANDROID_HOME:-/home/circleci/android-sdk}" >> local.properties
mkdir -p /work/preview-tools/src; sed "s/__CALL__/$CALL/; s/__WIDTH__/$W/" /work/preview-tools/PreviewHostActivity.kt.txt > /work/preview-tools/src/PreviewHostActivity.kt
bash gradlew -I /work/preview-tools/preview.init.gradle ":$UI_MODULE:assembleStgDebugAndroidTest" --max-workers=2 --console=plain > /work/preview-tools/gradle.log 2>&1 || { grep -E '^e: |error:|FAILED|Caused by' /work/preview-tools/gradle.log | head -20; grep -A12 'What went wrong' /work/preview-tools/gradle.log | head -40; exit 1; }
ls -la $UI_MODULE/build/outputs/apk/androidTest/stg/debug/*.apk
