# The website. Built in one stage, run from Next.js's small standalone output.
FROM node:22-bookworm-slim AS build
WORKDIR /src
COPY v2/package.json v2/package-lock.json ./
COPY v2/packages ./packages
COPY v2/apps ./apps
RUN npm ci --no-audit --no-fund && npm run build -w @uim/figma-plugin && npm run build -w @uim/web

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 UIM_PLUGIN_DIR=/app/figma-plugin NEXT_TELEMETRY_DISABLED=1
COPY --from=build /src/apps/web/.next/standalone ./
COPY --from=build /src/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /src/apps/web/public ./apps/web/public
# The Figma plugin people download from the website.
COPY --from=build /src/packages/figma-plugin/dist ./figma-plugin
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
