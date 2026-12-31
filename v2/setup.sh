#!/usr/bin/env bash
# UI Machine: first-time setup on a Linux PC (Windows: setup.ps1). See README-setup-linux.md.
#
#   bash setup.sh             ask, write the files, build and start
#   bash setup.sh --no-start  stop after writing the files
#
# Safe to run again: it keeps what is already there unless you type a new value. It never prints a secret.
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")"

step() { printf '\n\033[36m== %s\033[0m\n' "$*"; }
say()  { printf '  %s\n' "$*"; }
good() { printf '\033[32m  OK  %s\033[0m\n' "$*"; }
warn() { printf '\033[33m  !!  %s\033[0m\n' "$*"; }
stop() { printf '\n\033[31mSTOPPED: %s\033[0m\n' "$*" >&2; exit 1; }
random() { head -c 32 /dev/urandom | base64 | tr -d '\n'; }
open_page() { say "Open: $1"; if command -v xdg-open >/dev/null; then xdg-open "$1" >/dev/null 2>&1 & fi; }

# The value of a setting in .env from a previous run, or nothing.
old() { if [ -f .env ]; then sed -n "s/^$1=//p" .env | tail -1; fi; }
# True when this can be a Bitbucket Secret: one long word. A paste that failed leaves a stray character or nothing.
is_secret() { [ "${#1}" -ge 20 ] && case "$1" in *[![:graph:]]*) false ;; esac; }
# Asks until the paste worked. With "keep" as $2, just Enter gives an empty answer: keep the saved one.
ask_secret() {
  while :; do
    read -rsp "  $1: " REPLY || stop 'The Bitbucket Secret is needed to log in. Nothing was changed.'
    echo
    REPLY=$(printf '%s' "$REPLY" | tr -d '[:space:]')
    if is_secret "$REPLY" || { [ "${2:-}" = keep ] && [ -z "$REPLY" ]; }; then return; fi
    warn 'That is not a Bitbucket Secret: the paste did not work, or something else was copied.'
    say '    Copy the Secret again, paste it here (Ctrl+Shift+V, or Cmd+V on a Mac), and press Enter. Ctrl+C stops the setup.'
  done
}

# ----------------------------------------------------------------------------------------------------
step 'Checking this PC'

[ "$(id -u)" -ne 0 ] || stop 'Run this as your normal user, without sudo.'
[ "$(uname -m)" = x86_64 ] || stop "This PC is $(uname -m). Android build tools and Figma need a 64-bit Intel or AMD PC."
command -v docker >/dev/null || stop 'Docker is not installed. Do step 1 of README-setup-linux.md, then run this again.'
if ! problem=$(docker info 2>&1 >/dev/null); then
  case "$problem" in
    *'permission denied'*) stop 'Your user may not use Docker yet. Run: sudo usermod -aG docker $USER   then restart the PC and run this again.' ;;
    *) stop 'Docker is not running. Run: sudo systemctl enable --now docker   then run this again.' ;;
  esac
fi
docker compose version >/dev/null 2>&1 || stop 'Docker Compose is missing. Do step 1 of README-setup-linux.md, then run this again.'
good 'Docker is running'

ram=$(( ($(docker info --format '{{.MemTotal}}') + 536870912) / 1073741824 ))
if [ "$ram" -lt 15 ]; then warn "Docker has $ram GB of memory. 16 GB is the minimum; builds may fail."; else good "Memory: $ram GB"; fi
data=$(docker info --format '{{.DockerRootDir}}'); [ -d "$data" ] || data=/
free=$(df -Pk "$data" | awk 'NR==2 {print int($4/1048576)}')
if [ "$free" -lt 40 ]; then warn "$free GB free where Docker keeps its data. The first build needs about 40 GB."; else good "Free space: $free GB"; fi

# ----------------------------------------------------------------------------------------------------
step 'Private folder'

home=$(old UIM_HOME); home=${home:-$HOME/.uim}
mkdir -p "$home"; chmod 700 "$home"
good "Private files go in $home (never share this folder)"
[ -s "$home/db-password" ] || random | tr '+/=' 'xxx' > "$home/db-password"
# Never replaced: without the same key, saved build values cannot be read any more.
[ -s "$home/secrets-key" ] || printf 'k1:%s' "$(random)" > "$home/secrets-key"
# GitHub login is off on this machine: an empty secret turns it off.
[ -e "$home/github-client-secret" ] || : > "$home/github-client-secret"
good 'Database password and encryption key are there'

# ----------------------------------------------------------------------------------------------------
step 'Bitbucket'

# The whole team logs in through one Bitbucket app. Its Client ID is public (it shows in the login address);
# its Secret is not, so it is never in the code.
team_id=$(tr -d '[:space:]' < bitbucket-client-id)
bitbucket_id=$team_id
old_id=$(old BITBUCKET_CLIENT_ID)
if [ -n "$old_id" ] && [ "$old_id" != "$team_id" ]; then
  say 'This PC uses its own Bitbucket app. The team now shares one, so nobody has to look after their own.'
  read -rp '  Change to the team app? (Y/n): ' REPLY
  case "$REPLY" in [nN]*) bitbucket_id=$old_id ;; esac
fi

f=$home/bitbucket-client-secret
if [ "$bitbucket_id" = "$team_id" ]; then whose="the team's Bitbucket Secret (ask Hager for it)"; else whose='the Secret of your own Bitbucket app'; fi
# A saved Secret works only with the app it came from.
if [ "$old_id" = "$bitbucket_id" ] && [ -s "$f" ] && is_secret "$(tr -d '[:space:]' < "$f")"; then
  ask_secret "Paste $whose. Hidden; Enter = keep the saved one" keep
else
  ask_secret "Paste $whose. Nothing shows while you paste; press Enter after"
fi
new_secret=$REPLY
if [ -n "$new_secret" ]; then printf '%s' "$new_secret" > "$f"; good 'Saved the Bitbucket Secret'; else good 'Kept the saved Bitbucket Secret'; fi

# ----------------------------------------------------------------------------------------------------
step 'Claude'

good 'Nothing to do now: you connect your own Claude on the website, on the Accounts page'

# ----------------------------------------------------------------------------------------------------
step 'Writing v2/.env'

slots=$(old UIM_SLOTS); min_free=$(old UIM_MIN_FREE_GB)
known='UIM_HOME|BITBUCKET_CLIENT_ID|GITHUB_CLIENT_ID|UIM_SLOTS|UIM_MIN_FREE_GB|UIM_USER_ID|UIM_GROUP_ID'
{
  echo '# Written by setup.sh. Paths and settings only: secret values live in UIM_HOME.'
  echo "UIM_HOME=$home"
  echo "BITBUCKET_CLIENT_ID=$bitbucket_id"
  echo '# GitHub login is off on this machine.'
  echo 'GITHUB_CLIENT_ID='
  echo '# Jobs at once (1 on a 16 GB PC, 2 on 32 GB) and the free space a job needs to start.'
  echo "UIM_SLOTS=${slots:-$([ "$ram" -ge 31 ] && echo 2 || echo 1)}"
  echo "UIM_MIN_FREE_GB=${min_free:-15}"
  echo '# The website runs as this user, so it can read the private files.'
  echo "UIM_USER_ID=$(id -u)"
  echo "UIM_GROUP_ID=$(id -g)"
  # Keep any other setting a previous run or a person added.
  if [ -f .env ]; then grep -E '^[A-Z0-9_]+=' .env | grep -vE "^($known)=" || true; fi
} > .env.new
if [ -f .env ]; then cp .env .env.bak; fi
mv .env.new .env
good 'Wrote v2/.env'

if [ "${1:-}" = --no-start ]; then say 'Done. Start later with: docker compose --profile images build && docker compose up -d'; exit 0; fi

# ----------------------------------------------------------------------------------------------------
step 'Building (the first time takes 20-40 minutes: the Android image is big)'
docker compose --profile images build || stop 'The build failed. Scroll up for the first error.'
good 'Built'

step 'Starting'
docker compose up -d || stop 'Could not start.'
# Secrets are read only at the start, and "up" does not restart a program because a secret file changed.
if [ -n "$new_secret" ]; then
  docker compose restart web worker || stop 'Could not restart with the new Secret. Run: docker compose restart web worker'
fi
up=
for _ in $(seq 60); do
  if curl -s -o /dev/null --max-time 3 http://localhost:3000; then up=1; break; fi
  sleep 3
done
[ -n "$up" ] || stop 'The website did not answer on http://localhost:3000. Run: docker compose logs web worker'
good 'Everything is running'

# ----------------------------------------------------------------------------------------------------
step 'Figma'

# Figma runs inside the machine, so nobody installs it. The login goes to the website account opened at the end.
page=http://localhost:3000
figma=; why=
say 'Opening Figma (about 30 seconds)...'
while read -r word rest; do
  case "$word" in
    CONNECTED) good 'Figma is connected already'; figma=1 ;;
    SCREEN)
      say 'A page with Figma opens. Press "Log in with browser" there and sign in with your Figma account.'
      say 'Then press "Open the desktop app", once. The page says when it is done.'
      say 'Use an account that can edit the design file, or your own copy of it. You have 10 minutes.'
      open_page "$rest" ;;
    DONE) good 'Signed in to Figma. You can close its page'; figma=1; page="$page/connect-figma/setup?key=$rest" ;;
    FAILED) why=$rest ;;
  esac
done < <(docker compose exec -T worker node --import tsx apps/worker/src/figma-setup.ts </dev/null)
[ -n "$figma" ] || warn "Figma is not connected. $why Do it on the website later: Accounts > Connect next to Figma."

step 'All done'
say 'Press "Continue with Bitbucket", then connect Claude under Accounts.'
if [ -n "$old_id" ] && [ "$old_id" != "$bitbucket_id" ]; then
  say 'The Bitbucket app changed: under Accounts, press "Connect again" next to Bitbucket, once.'
fi
open_page "$page"
