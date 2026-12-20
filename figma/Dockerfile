# Figma + Design Twin, plus a loop that pulls a frame when the builder asks for one.
FROM figma-docker-test:v2
USER root
RUN mkdir -p /jobs && chmod 777 /jobs
USER app
COPY --chown=app pull-loop.sh /home/app/pull-loop.sh
CMD ["bash","-c","bash /home/app/pull-loop.sh & exec bash /home/app/start.sh"]
