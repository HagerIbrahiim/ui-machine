#!/bin/bash
# Opens Figma, the design file and the Design Twin plugin with no clicks, and keeps them alive.
# FIGMA_FILE_URL = the design file to open.
S=/tmp/state; say(){ echo "$(date +%T) $*" | tee -a /tmp/start.log; echo "$*" > $S; }
: "${FIGMA_FILE_URL:?set FIGMA_FILE_URL}"
clear_locks(){ rm -f ~/.config/figma-linux/SingletonLock ~/.config/figma-linux/SingletonCookie ~/.config/figma-linux/SingletonSocket; }
rm -f /tmp/.X1-lock /tmp/.X11-unix/X1; clear_locks
Xvfb :1 -screen 0 1440x900x24 & sleep 2
openbox & x11vnc -display :1 -forever -shared -nopw -localhost -quiet >/dev/null 2>&1 &
websockify --web /usr/share/novnc 6080 localhost:5900 >/dev/null 2>&1 &
xdg-mime default firefox.desktop x-scheme-handler/http x-scheme-handler/https text/html
xdg-mime default figma-linux.desktop x-scheme-handler/figma
dtwin plugin install >/dev/null 2>&1; mkdir -p ~/dtplugin; cp ~/.config/design-twin/figma-plugin/* ~/dtplugin/
FIGMA_DAEMON_IDLE_MIN=0 dtwin serve > /tmp/dtwin.log 2>&1 &

connected(){ dtwin status 2>/dev/null | grep -q '"pluginConnected": true'; }
figma_up(){ pgrep -f '^/opt/figma-linux/figma-linux' >/dev/null; }
close_figma(){ pkill -TERM -f '^/opt/figma-linux/figma-linux'; sleep 4; pkill -KILL -f '^/opt/figma-linux/figma-linux'; pkill -f '^dbus-launch'; sleep 1; }
open_figma(){ say "opening Figma"; clear_locks
  dbus-launch --exit-with-session figma-linux --no-sandbox > /tmp/figma.log 2>&1 &
  for i in $(seq 30); do sleep 2; xdotool search --onlyvisible --name '^Figma$' >/dev/null 2>&1 && break; done; sleep 12
  grep -q 'already signed in?,false' /tmp/figma.log || open_file; }
# A second copy of the app hands the link to the first one, then hangs (a bug in this build), so it is killed after 10 s.
open_file(){ say "opening the design file"
  timeout -s KILL 10 figma-linux --no-sandbox "${FIGMA_FILE_URL/\/design\///file/}" >/tmp/second.log 2>&1; sleep 15
  xdotool mousemove 260 20 click 1; sleep 15; import -window root /tmp/opened.png; }
px(){ import -window root -crop 1x1+720+750 +repage -depth 8 txt:- | grep -oE '#[0-9A-F]{6}' | head -1; }
run_plugin(){ W=$(xdotool search --onlyvisible --name '^Figma$' 2>/dev/null | head -1); [ -z "$W" ] && return
  say "try $1: run the plugin"; xdotool windowactivate "$W"; sleep 1; xdotool mousemove 700 780 click 1; sleep 1; xdotool key Escape; sleep 1
  before=$(px); xdotool key ctrl+slash; sleep 3
  if [ "$(px)" = "$before" ] || [ "$(px)" != "#FFFFFF" ]; then say "search box did not open, typing nothing"; import -window root /tmp/after$1.png; return; fi
  xdotool type --delay 60 "Design Twin"; sleep 4; import -window root /tmp/try$1.png; xdotool key Return; sleep 12; import -window root /tmp/after$1.png; }
trap 'say stopping; close_figma; exit 0' TERM INT

n=0; open_figma
while true; do
  if connected; then [ "$(cat $S)" = READY ] || say READY; n=0; sleep 10 & wait $!; continue; fi
  if ! figma_up; then say "Figma is closed, reopening"; open_figma; fi
  if grep -q 'already signed in?,false' /tmp/figma.log; then say "LOGIN NEEDED: open the screen and sign in"; sleep 20 & wait $!; continue; fi
  n=$((n+1)); if [ $n -gt 6 ]; then say "FAILED: plugin did not connect, restarting Figma"; close_figma; n=0; continue; fi
  run_plugin $n
done
