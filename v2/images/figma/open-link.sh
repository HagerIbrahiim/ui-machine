#!/bin/bash
# Firefox gives Figma's "you are signed in" link here, and this gives it to the Figma app. The link works once, and
# the app needs some seconds: a second press in that time sent it twice and broke the sign-in, so it is dropped.
exec 9> /tmp/open-link.lock; flock -n 9 || exit 0
echo "LOGIN NEEDED: signing in" > /tmp/state
# A second copy of the app hands the link to the first one, then hangs (a bug in this build).
timeout -s KILL 10 /opt/figma-linux/figma-linux --no-sandbox "$1" > /tmp/second.log 2>&1 9>&-
W=$(xdotool search --onlyvisible --name '^Figma$' 2>/dev/null | head -1); [ -n "$W" ] && xdotool windowactivate "$W"
sleep 10
# start.sh changes the state when the sign-in worked.
[ "$(cat /tmp/state)" = "LOGIN NEEDED: signing in" ] && echo "LOGIN NEEDED: try again" > /tmp/state
exit 0
