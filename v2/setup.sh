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
ask() { # question, current value -> REPLY
  if [ -n "$2" ]; then read -rp "  $1 [Enter = keep '$2']: " REPLY; else read -rp "  $1: " REPLY; fi
  REPLY=$(printf '%s' "${REPLY:-$2}" | tr -d '[:space:]')
}
ask_secret() { read -rsp "  $1: " REPLY; echo; REPLY=$(printf '%s' "$REPLY" | tr -d '[:space:]'); }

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
step 'Bitbucket client (README-setup-linux.md, step 4)'

say 'When you saved the OAuth client, Bitbucket generated two codes: Client ID and Secret. Copy them from that page.'
ask 'Paste the Client ID' "$(old BITBUCKET_CLIENT_ID)"; bitbucket_id=$REPLY
[ -n "$bitbucket_id" ] || stop 'The Bitbucket Client ID is needed to log in.'
f=$home/bitbucket-client-secret
if [ -s "$f" ]; then ask_secret 'Paste the Secret (hidden; Enter = keep the saved one)'; else ask_secret 'Paste the Secret (nothing shows while you paste; press Enter after)'; fi
if [ -n "$REPLY" ]; then printf '%s' "$REPLY" > "$f"; fi
[ -s "$f" ] || stop 'The Bitbucket secret is needed to log in.'
good 'Bitbucket secret saved'

# ----------------------------------------------------------------------------------------------------
step 'Claude'

claude_file=$home/claude-token; redo=y
if [ -s "$claude_file" ]; then read -rp '  A Claude token is already saved. Make a new one? (y/N): ' redo; fi
if [[ $redo == [yY]* ]]; then
  command -v claude >/dev/null || stop 'Claude Code is not installed. Get it from https://code.claude.com/docs, then run this again.'
  say 'Sign in in the browser, then copy the long token it prints (starts with sk-ant-).'
  claude setup-token
  ask_secret 'Paste the token (hidden)'
  [ -n "$REPLY" ] || stop 'The Claude token is needed: the machine uses your Claude subscription.'
  [[ $REPLY == sk-ant-* ]] || warn 'This does not look like a Claude token (it should start with sk-ant-). Saved anyway.'
  printf '%s' "$REPLY" > "$claude_file"
fi
good 'Claude token saved'

# ----------------------------------------------------------------------------------------------------
step 'Figma file (README-setup-linux.md, step 5)'

say "The link of your project's whole design file, not of one screen (no node-id needed)."
say 'Open the file in your browser and copy its address: https://www.figma.com/design/<your file code>/<name>'
say 'Use a file you can EDIT: your own copy (Duplicate to drafts), not the original you can only view.'
while :; do
  ask "Paste the link of your project's whole Figma file" "$(old FIGMA_FILE_URL)"; figma=${REPLY%%\?*}
  [[ $figma =~ ^https://www\.figma\.com/(design|file)/[A-Za-z0-9]+ ]] && break
  warn 'That is not a Figma file link (https://www.figma.com/design/...).'
done

# ----------------------------------------------------------------------------------------------------
step 'Writing v2/.env'

slots=$(old UIM_SLOTS); min_free=$(old UIM_MIN_FREE_GB)
known='UIM_HOME|CLAUDE_TOKEN_FILE|FIGMA_FILE_URL|BITBUCKET_CLIENT_ID|GITHUB_CLIENT_ID|UIM_SLOTS|UIM_MIN_FREE_GB|UIM_USER_ID|UIM_GROUP_ID'
{
  echo '# Written by setup.sh. Paths and settings only: secret values live in UIM_HOME.'
  echo "UIM_HOME=$home"
  echo "CLAUDE_TOKEN_FILE=$claude_file"
  echo "FIGMA_FILE_URL=$figma"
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
docker compose --profile images build || stop 'The build failed. Scroll up for the first error, and see README-setup-linux.md, "When something fails".'
good 'Built'

step 'Starting'
docker compose up -d || stop 'Could not start. See README-setup-linux.md, "When something fails".'
up=
for _ in $(seq 60); do
  if curl -s -o /dev/null --max-time 3 http://localhost:3000; then up=1; break; fi
  sleep 3
done
[ -n "$up" ] || stop 'The website did not answer on http://localhost:3000. Run: docker compose logs web worker'
good 'Everything is running'

step 'Last step: sign in to Figma (only the first time)'
say 'Sign in on the page that opens, then leave it. The design file and the plugin open by themselves.'
open_page 'http://localhost:6080/vnc.html?autoconnect=1&reconnect=1&view_only=0&resize=scale'
say 'Waiting for Figma (up to 15 minutes)...'
last=; ready=
for _ in $(seq 180); do
  # Only the lines that start with a time are Figma's status; other programs write there too.
  line=$(docker compose logs figma --tail 50 --no-color --no-log-prefix 2>/dev/null | grep -E '^[0-9]{2}:[0-9]{2}:[0-9]{2} ' | tail -1 || true)
  if [[ $line == *READY ]]; then ready=1; break; fi
  if [ "$line" != "$last" ]; then say "  $line"; last=$line; fi
  sleep 5
done
[ -n "$ready" ] || stop 'Figma is not ready yet. Everything else is running. See README-setup-linux.md, "When something fails", then run this again.'
good 'Figma is ready'

step 'All done'
say 'Press "Continue with Bitbucket" and build your first screen.'
open_page http://localhost:3000
