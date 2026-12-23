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
