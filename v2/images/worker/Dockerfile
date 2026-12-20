# Runs jobs: clones, asks the Figma box for the design, starts the job boxes, opens the PR.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/* \
  && git config --system --add safe.directory '*'
WORKDIR /opt/uim/app
COPY v2/package.json v2/package-lock.json ./
COPY v2/packages ./packages
COPY v2/apps ./apps
RUN npm ci --omit=dev --no-audit --no-fund
ENTRYPOINT ["node", "--import", "tsx", "apps/cli/src/main.ts"]
