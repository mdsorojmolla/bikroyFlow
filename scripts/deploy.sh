#!/bin/sh
# Builds for GitHub Pages and publishes dist to the gh-pages branch.
set -e
BASE_PATH=/bikroyFlow/ npm run build
rm -rf .deploy && cp -r dist .deploy && cd .deploy
git init -q -b gh-pages && git add -A
git -c user.name="$(git -C .. config user.name)" -c user.email="$(git -C .. config user.email)" commit -q -m "Publish site"
git push -q -f https://github.com/mdsorojmolla/bikroyFlow gh-pages
cd .. && rm -rf .deploy
