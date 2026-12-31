# Figma's app (figma-linux) with the Design Twin plugin, so nobody needs Figma on their own PC. The worker starts one
# per person and only while it is needed: to sign in on its screen (port 6080), or to read frames (port 7080).
# Holds no login: the Figma login lives in the volume on /home/app/.config.
FROM ubuntu:22.04
ENV DEBIAN_FRONTEND=noninteractive

# A virtual screen (Xvfb), a window manager, and the web screen (noVNC), plus the libraries Figma needs.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl unzip xvfb x11vnc openbox novnc websockify xterm xclip dbus-x11 imagemagick x11-apps \
      libgl1-mesa-dri libgl1 libegl1 libgbm1 libasound2 libnss3 libgtk-3-0 libxss1 libxtst6 libsecret-1-0 libnotify4 \
      xdg-utils fonts-noto-core \
 && rm -rf /var/lib/apt/lists/*

# Figma for Linux.
RUN curl -fL -o /tmp/figma.deb https://github.com/Figma-Linux/figma-linux/releases/download/v0.11.5/figma-linux_0.11.5_linux_amd64.deb \
 && apt-get update && apt-get install -y --no-install-recommends /tmp/figma.deb \
 && rm /tmp/figma.deb && rm -rf /var/lib/apt/lists/*

# Firefox, for Figma's "sign in with the browser" step; xdotool to open the plugin without clicks; tini.
RUN apt-get update && apt-get install -y --no-install-recommends \
      xz-utils xdotool libdbus-glib-1-2 libpci3 desktop-file-utils tini procps \
 && curl -fsSL "https://download.mozilla.org/?product=firefox-esr-latest-ssl&os=linux64&lang=en-US" -o /tmp/ff.tar \
 && mkdir -p /opt/ff && tar -xf /tmp/ff.tar -C /opt/ff --strip-components=1 && rm /tmp/ff.tar \
 && ln -s /opt/ff/firefox /usr/local/bin/firefox \
 && printf "[Desktop Entry]\nType=Application\nName=Firefox\nExec=/opt/ff/firefox %%u\nMimeType=text/html;x-scheme-handler/http;x-scheme-handler/https;\n" \
      > /usr/share/applications/firefox.desktop \
 && printf "[Desktop Entry]\nType=Application\nName=Figma\nExec=/home/app/open-link.sh %%u\nMimeType=x-scheme-handler/figma;\n" \
      > /usr/share/applications/uim-open-link.desktop \
 && update-desktop-database /usr/share/applications \
 && rm -rf /var/lib/apt/lists/*
# No first-run questions, and Figma's links open without asking.
COPY v2/images/figma/firefox-policies.json /opt/ff/distribution/policies.json

RUN useradd -m app
USER app
ENV HOME=/home/app PATH=/home/app/.bun/bin:/usr/local/bin:/usr/bin:/bin DISPLAY=:1

# Bun runs Design Twin's server and the export server.
RUN curl -fsSL https://bun.sh/install | bash -s "bun-v1.4.5" && bun add -g @design-twin/dtwin@0.2.0
WORKDIR /home/app
RUN mkdir -p /home/app/.config
VOLUME ["/home/app/.config"]

COPY --chown=app v2/images/figma/start.sh /home/app/start.sh
COPY --chown=app v2/images/figma/server.mjs /home/app/export-server.mjs
COPY --chown=app v2/images/figma/plugin.mjs v2/packages/figma-plugin/src/faster.mjs v2/packages/figma-plugin/src/export.js /home/app/plugin/
# The page a person signs in on: noVNC's screen, and what the box is doing.
COPY --chown=app v2/images/figma/screen /home/app/screen
COPY --chown=app v2/images/figma/open-link.sh /home/app/open-link.sh
# A Windows checkout may turn line ends into CRLF, which bash cannot run.
RUN sed -i 's/\r$//' start.sh open-link.sh && chmod +x open-link.sh \
 && ln -s /usr/share/novnc/core /usr/share/novnc/vendor screen/ && ln -s /tmp/state screen/state

EXPOSE 6080 7080
ENTRYPOINT ["tini", "--"]
CMD ["bash", "-c", "/home/app/.bun/bin/bun /home/app/export-server.mjs & exec bash /home/app/start.sh"]
