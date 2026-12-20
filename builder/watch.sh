#!/bin/bash
# Looks at the repo every 15 s. A push that adds or changes ui-request.json on a ui/* branch starts a job.
umask 000
mkdir -p /work/seen; REPO=${REPO_URL:-/repo.git}
git config --global --add safe.directory '*'; git config --global user.name ui-machine; git config --global user.email ui-machine@localhost
echo 'machine is ready, waiting for a push'
while true; do
  git ls-remote "$REPO" 'refs/heads/ui/*' 2>/tmp/ls.err | while read -r sha ref; do
    [ -e "/work/seen/$sha" ] && continue
    touch "/work/seen/$sha"; branch=${ref#refs/heads/}
    bash /machine/job.sh "$branch" "$sha" </dev/null || echo "job for $branch ended with an error"
  done
  sleep 15
done
