#!/bin/bash
# Waits for /jobs/<id>/pull.request (one line: the Figma link) and writes the design to /jobs/<id>/out.
umask 000
while sleep 3; do
  for r in /jobs/*/pull.request; do
    [ -f "$r" ] || continue
    [ "$(cat /tmp/state 2>/dev/null)" = READY ] || continue
    d=$(dirname "$r"); mv "$r" "$d/pull.running"; mkdir -p "$d/out"; ok=0
    for try in 1 2 3; do
      if (cd "$d/out" && timeout 600 dtwin pull --node "$(cat "$d/pull.running")") >"$d/pull.log" 2>&1; then ok=1; break; fi
      sleep 20
    done
    if [ $ok = 1 ]; then mv "$d/pull.running" "$d/pull.done"; else mv "$d/pull.running" "$d/pull.failed"; fi
  done
done
