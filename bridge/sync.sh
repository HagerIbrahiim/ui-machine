#!/bin/bash
# The carrier. Copies ui/ branches from Bitbucket to the machine, and the machine's result back.
# It runs on the PC with the PC's own Git access, so the containers never hold a Bitbucket login.
# usage: sync.sh <branch or pattern that starts with ui/>     It never force-pushes to Bitbucket.
P=$1; case "$P" in ui/?*) ;; *) echo "the pattern must start with ui/"; exit 1;; esac
BB=${BITBUCKET_URL:-git@ssh.bitbucket.org:trianglz/mobil_care.git}; G="git --git-dir=${BRIDGE:-$(cd "$(dirname "$0")/.." && pwd)/bridge.git}"
export GIT_SSH_COMMAND="ssh -o BatchMode=yes -o ConnectTimeout=20"; say(){ echo "$(date +%T) $*"; }
once(){
  L=$($G ls-remote "$BB" "refs/heads/$P" 2>&1) || { say "cannot reach Bitbucket: $(echo "$L" | tail -1)"; return; }
  # Only branches that exist on Bitbucket are touched, so a deleted branch is never created again.
  while read -r sha ref; do
    [ -n "$ref" ] || continue; have=$($G rev-parse -q --verify "$ref")
    [ "$have" = "$sha" ] && continue
    $G fetch -q --no-tags "$BB" "$ref" || { say "could not read $ref"; continue; }
    if [ -z "$have" ] || $G merge-base --is-ancestor "$have" "$sha"; then $G update-ref "$ref" "$sha" && say "new push: $ref"
    elif $G merge-base --is-ancestor "$sha" "$have"; then $G push -q "$BB" "$have:$ref" && say "result sent back: $ref"
    else $G update-ref "refs/kept/${ref#refs/heads/}-${have:0:8}" "$have"; $G update-ref "$ref" "$sha"; say "$ref changed on Bitbucket; took the new one, old result kept as ${have:0:8}"; fi
  done <<< "$L"; }
# A build can fill drive C, so the builder (and only the builder) is stopped when less than 8 GB is left.
guard(){ F=$(df --output=avail -BG /c 2>/dev/null | tail -1 | tr -dc 0-9); [ -n "$F" ] && [ "$F" -lt "${MIN_GB:-8}" ] || return
  [ -n "$(docker ps -q -f name=^ui-machine-builder-1$)" ] && docker stop ui-machine-builder-1 >/dev/null && say "STOPPED the builder: only $F GB left on C. Free some space, then: docker start ui-machine-builder-1"; }
say "carrying $P"; while true; do once; [ -z "$ONCE" ] && guard; [ -n "$ONCE" ] && break; sleep 15; done
