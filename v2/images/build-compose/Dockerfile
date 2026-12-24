# The Compose adapter's build box: Android tools, the generic render harness, Design Twin's compare
# scripts, and the build server. No secret is stored in this image: they arrive as env vars per job.
#
# The first four instructions are byte-identical to the POC's builder/Dockerfile on purpose: Docker then
# reuses the POC's cached layers (several GB of Android SDK) instead of downloading them again.
FROM cimg/android:2025.04
USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3-pil tini unzip \
  && mkdir -p /jobs /work /machine && chmod 777 /jobs /work
USER circleci
RUN SDK=${ANDROID_HOME:-/home/circleci/android-sdk}; SM=$(command -v sdkmanager || ls $SDK/cmdline-tools/*/bin/sdkmanager | head -1); \
  (yes || true) | "$SM" --sdk_root="$SDK" "platforms;android-37.0" "cmake;3.22.1" "ndk;28.2.13676358" >/tmp/sdk.log 2>&1 || (tail -20 /tmp/sdk.log; exit 1)
# The build tools current Android projects ask for. Without them Gradle downloads 64 MB again in every job,
# because each job gets a fresh box. A project that needs another version still works, only slower.
RUN SDK=${ANDROID_HOME:-/home/circleci/android-sdk}; SM=$(command -v sdkmanager || ls $SDK/cmdline-tools/*/bin/sdkmanager | head -1); \
  (yes || true) | "$SM" --sdk_root="$SDK" "build-tools;36.0.0" >/tmp/sdk.log 2>&1 || (tail -20 /tmp/sdk.log; exit 1)
USER root
RUN apt-get update && apt-get install -y --no-install-recommends rsync xz-utils && rm -rf /var/lib/apt/lists/*
ARG NODE_VERSION=22.15.1
RUN curl -fsSL https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz | tar -xJ -C /usr/local --strip-components=1
RUN curl -fsSL https://bun.sh/install | BUN_INSTALL=/usr/local bash -s "bun-v1.4.5"
# Android itself, as Robolectric draws with it (220 MB). Robolectric looks here first; without it, every job
# downloads it again, because each job gets a fresh box. It goes with two lines in the code: `sdk = [36]` in
# render-files.ts and the Robolectric version in ui.init.gradle. Change one of them and this changes too.
# A copy in downloads/ is used when there is one (see the note there). Either way the checksum must match.
ARG ANDROID_ALL=16-robolectric-13921718-2-i7
ARG ANDROID_ALL_SHA512=320d9c079fd6ce64a61587d31aad44c76c26c9684b47f1b3287db24f0e0cbfe92da5e92f429baf051e224af8ddcddec50adc96c8a73f8fe007c25bb5d21feafe
RUN --mount=type=bind,source=v2/images/build-compose/downloads,target=/downloads \
  P=org/robolectric/android-all-instrumented/${ANDROID_ALL}; F=android-all-instrumented-${ANDROID_ALL}.jar; D=/root/.m2/repository/$P; \
  mkdir -p "$D" && { cp "/downloads/$F" "$D/$F" 2>/dev/null \
    || curl -fsSL --retry 5 -o "$D/$F" "https://maven-central.storage-download.googleapis.com/maven2/$P/$F" \
    || curl -fsSL --retry 5 -o "$D/$F" "https://repo1.maven.org/maven2/$P/$F"; } \
  && echo "${ANDROID_ALL_SHA512}  $D/$F" | sha512sum -c -
ENV ANDROID_HOME=/home/circleci/android-sdk HARNESS_DIR=/opt/uim/harness DESIGN_TWIN_DIR=/opt/uim/design-twin
COPY builder/plugin /opt/uim/design-twin
COPY v2/packages/adapter-compose/harness /opt/uim/harness
WORKDIR /opt/uim/app
COPY v2/package.json v2/package-lock.json ./
COPY v2/packages ./packages
COPY v2/apps ./apps
RUN npm ci --omit=dev --no-audit --no-fund
RUN chmod -R a+rX /opt/uim
ENTRYPOINT ["tini", "--"]
CMD ["npx", "tsx", "packages/build-server/src/main.ts"]
