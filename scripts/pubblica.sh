#!/bin/sh
# Pubblica il gioco su GitHub Pages (ramo gh-pages): compila e carica la cartella dist.
# Uso: npm run pubblica
set -e
npm test
npm run build
cd dist
touch .nojekyll
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C .. config user.name)" -c user.email="$(git -C .. config user.email)" commit -q -m "Pubblicazione $(date '+%Y-%m-%d %H:%M')"
git push -q -f "$(git -C .. remote get-url origin)" gh-pages
cd ..
rm -rf dist/.git
echo "Pubblicato. Tra 1-2 minuti è online."
