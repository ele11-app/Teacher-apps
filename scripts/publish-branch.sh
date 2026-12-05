#!/usr/bin/env bash
# Replaces <branch> with a single commit holding the files in <folder>.
# Used to keep the latest test results and APKs easy to fetch with git.
# Usage (inside the repository checkout): scripts/publish-branch.sh <branch> <folder>
set -euo pipefail
BRANCH="$1"
SOURCE="$(cd "$2" && pwd)"
WORK="$(mktemp -d)"
cp -R "$SOURCE/." "$WORK/"
cd "$WORK"
git init -q -b "$BRANCH"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A
git commit -q -m "Latest files for $BRANCH ($(date -u +%Y-%m-%dT%H:%MZ))"
AUTH="$(git -C "$GITHUB_WORKSPACE" config --get http.https://github.com/.extraheader || true)"
if [ -z "$AUTH" ] && [ -d "$GITHUB_WORKSPACE/repo" ]; then
  AUTH="$(git -C "$GITHUB_WORKSPACE/repo" config --get http.https://github.com/.extraheader || true)"
fi
git -c "http.https://github.com/.extraheader=$AUTH" push -q -f \
  "https://github.com/$GITHUB_REPOSITORY.git" "HEAD:refs/heads/$BRANCH"
echo "Pushed $(git ls-files | wc -l) file(s) to $BRANCH"
