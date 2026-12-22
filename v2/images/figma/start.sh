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
# The plugin asks a person to paste the bridge's token once. Both sides live in this box, so this copy already has it.
# On a new PC the server makes the token when it starts.
for i in $(seq 20); do [ -s ~/.config/design-twin/bridge-token ] && break; sleep 0.5; done
bun -e '
  const fs = require("fs"), home = process.env.HOME, js = home + "/dtplugin/code.js";
  const token = fs.readFileSync(home + "/.config/design-twin/bridge-token", "utf8").trim();
  const ask = "typeof token === \"string\" ? token : \"\"", code = fs.readFileSync(js, "utf8");
  if (!token || code.split(ask).length !== 2) throw new Error("this Design Twin version stores its token differently");
  fs.writeFileSync(js, code.replace(ask, () => JSON.stringify(token)));' || say "could not give the plugin its token"

connected(){ dtwin status 2>/dev/null | grep -q '"pluginConnected": true'; }
figma_up(){ pgrep -f '^/opt/figma-linux/figma-linux' >/dev/null; }
close_figma(){ pkill -TERM -f '^/opt/figma-linux/figma-linux'; sleep 4; pkill -KILL -f '^/opt/figma-linux/figma-linux'; pkill -f '^dbus-launch'; sleep 1; }
# A new login does not know the Design Twin plugin. Figma keeps its list of local plugins in this file, and rewrites
# the file when it closes, so the plugin is added only while Figma is closed.
CFG=~/.config/figma-linux/settings.json
plugin_added(){ grep -q '"design-twin"' $CFG 2>/dev/null; }
add_plugin(){ [ -f $CFG ] && ! plugin_added || return 0; say "adding the Design Twin plugin"
  CFG=$CFG DIR=~/dtplugin bun -e '
    const fs = require("fs"), { CFG, DIR } = process.env;
    const s = JSON.parse(fs.readFileSync(CFG, "utf8")), m = JSON.parse(fs.readFileSync(DIR + "/manifest.json", "utf8"));
    const list = (s.app ??= {}).savedExtensions ??= [];
    list.push({ id: Math.max(0, ...list.map((e) => e.id)) + 1, path: DIR, lastKnownName: m.name, lastKnownPluginId: m.id,
      cachedContainsWidget: false, files: ["manifest.json", m.main, m.ui] });
    fs.writeFileSync(CFG, JSON.stringify(s, null, 2));'; }
# Figma writes 'already signed in?' only once, when it opens. A sign-in after that shows up as the user being set.
signed_in(){ ! grep -q 'already signed in?,false' /tmp/figma.log || grep -q 'setAuthedUsersWithPrefs' /tmp/figma.log; }
open_figma(){ add_plugin; say "opening Figma"; clear_locks
  dbus-launch --exit-with-session figma-linux --no-sandbox > /tmp/figma.log 2>&1 &
  for i in $(seq 30); do sleep 2; xdotool search --onlyvisible --name '^Figma$' >/dev/null 2>&1 && break; done; sleep 12
  if signed_in; then open_file; fi; }
# A second copy of the app hands the link to the first one, then hangs (a bug in this build), so it is killed after 10 s.
open_file(){ say "opening the design file"
  timeout -s KILL 10 figma-linux --no-sandbox "${FIGMA_FILE_URL/\/design\///file/}" >/tmp/second.log 2>&1; sleep 15
  xdotool mousemove 260 20 click 1; sleep 15; import -window root /tmp/opened.png; }
px(){ import -window root -crop 1x1+720+750 +repage -depth 8 txt:- | grep -oE '#[0-9A-F]{6}' | head -1; }
run_plugin(){ plugin_added || { say "the plugin is not in Figma's list yet"; close_figma; return; }
  W=$(xdotool search --onlyvisible --name '^Figma$' 2>/dev/null | head -1); [ -z "$W" ] && return
  say "try $1: run the plugin"; xdotool windowactivate "$W"; sleep 1; xdotool mousemove 700 780 click 1; sleep 1; xdotool key Escape; sleep 1
  before=$(px); xdotool key ctrl+slash; sleep 3
  if [ "$(px)" = "$before" ] || [ "$(px)" != "#FFFFFF" ]; then say "search box did not open, typing nothing"; import -window root /tmp/after$1.png; return; fi
  xdotool type --delay 60 "Design Twin"; sleep 4; import -window root /tmp/try$1.png
  # No list of results: Enter would send the words to Figma's AI agent instead of running the plugin.
  if [ "$(px)" != "#FFFFFF" ]; then say "the plugin is not in the search results, not pressing Enter"; xdotool key ctrl+a BackSpace Escape; return; fi
  xdotool key Return; sleep 12; import -window root /tmp/after$1.png; }
trap 'say stopping; close_figma; exit 0' TERM INT

n=0; waiting=; open_figma
while true; do
  if connected; then [ "$(cat $S)" = READY ] || say READY; n=0; sleep 10 & wait $!; continue; fi
  if ! figma_up; then say "Figma is closed, reopening"; open_figma; fi
  if ! signed_in; then
    case "$(cat $S)" in LOGIN*) ;; *) say "LOGIN NEEDED: open the screen and sign in" ;; esac
    waiting=1; sleep 5 & wait $!; continue
  fi
  # Just signed in: close the browser, so it does not cover Figma, then open the design file.
  if [ -n "$waiting" ]; then waiting=; say "signed in"; sleep 8; pkill -f '^/opt/ff/firefox'; sleep 1; n=0
    if plugin_added; then open_file; else close_figma; open_figma; fi
  fi
  n=$((n+1)); if [ $n -gt 6 ]; then say "FAILED: plugin did not connect, restarting Figma"; close_figma; n=0; continue; fi
  run_plugin $n
done
