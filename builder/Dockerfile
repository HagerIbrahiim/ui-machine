# Builds Mobil Care, draws the screen, runs Claude Code. No secret is stored in this image.
FROM cimg/android:2025.04
USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3-pil tini unzip \
  && mkdir -p /jobs /work /machine && chmod 777 /jobs /work
USER circleci
RUN SDK=${ANDROID_HOME:-/home/circleci/android-sdk}; SM=$(command -v sdkmanager || ls $SDK/cmdline-tools/*/bin/sdkmanager | head -1); \
  (yes || true) | "$SM" --sdk_root="$SDK" "platforms;android-37.0" "cmake;3.22.1" "ndk;28.2.13676358" >/tmp/sdk.log 2>&1 || (tail -20 /tmp/sdk.log; exit 1)
RUN curl -fsSL https://bun.sh/install | bash -s "bun-v1.4.5" && curl -fsSL https://claude.ai/install.sh | bash
ENV PATH=/home/circleci/.local/bin:/home/circleci/.bun/bin:$PATH
USER root
RUN mkdir -p /home/circleci/.m2 && chown circleci:circleci /home/circleci/.m2
COPY . /machine/
RUN chmod -R a+rX /machine
USER circleci
WORKDIR /work
ENTRYPOINT ["tini","--"]
CMD ["bash","/machine/watch.sh"]
