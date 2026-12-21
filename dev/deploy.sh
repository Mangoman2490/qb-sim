#!/bin/sh
# Publishes the current game to GitHub Pages: rebuilds the offline cache list, commits, pushes.
set -e
cd "$(dirname "$0")/.."
python3 dev/build-sw.py
git add -A
git commit -q -m "${1:-Update game}" || echo "(nothing new to commit)"
git push -q
echo "Pushed. GitHub Pages updates in about a minute."
