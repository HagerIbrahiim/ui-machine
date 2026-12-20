# Figma desktop + Design Twin (and its Bun, which runs the export server) (from the POC's base image) + a small export server instead of folder polling.
# Blocker before any server move: the recipe of figma-docker-test:v2 must be found or rebuilt.
FROM figma-docker-test:v2
COPY --chown=app v2/images/figma/server.mjs /home/app/export-server.mjs
EXPOSE 7080
CMD ["bash","-c","/home/app/.bun/bin/bun /home/app/export-server.mjs & exec bash /home/app/start.sh"]
