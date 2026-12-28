#!/bin/sh
# Builds the Chrome Web Store upload: runtime files and the licences only.
set -eu
cd "$(dirname "$0")/.."
version=$(node -p "require('./manifest.json').version")
mkdir -p dist
out="dist/biscuits-$version.zip"
rm -f "$out"
# --error-unmatch and the separate assignment make a missing or renamed path fail the build.
files=$(git ls-files --error-unmatch manifest.json src pages popup ui media/16.png media/48.png media/128.png LICENSE VARCON-LICENSE.txt)
printf '%s\n' "$files" | zip -q -X "$out" -@
echo "$PWD/$out"
