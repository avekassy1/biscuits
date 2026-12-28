#!/bin/sh
# Builds the store uploads: runtime files and the licences only.
# biscuits-<version>.zip is for Chrome and Edge; biscuits-<version>-firefox.zip is the same with its own manifest.
set -eu
cd "$(dirname "$0")/../extension"
version=$(node -p "require('./manifest.json').version")
mkdir -p ../dist
out="../dist/biscuits-$version.zip"
firefox="../dist/biscuits-$version-firefox.zip"
rm -f "$out" "$firefox"
# --error-unmatch and the separate assignment make a missing or renamed path fail the build.
files=$(git ls-files --error-unmatch manifest.json src pages popup ui media/16.png media/48.png media/128.png VARCON-LICENSE.txt)
printf '%s\n' "$files" | zip -q -X "$out" -@
zip -q -X -j "$out" ../LICENSE

# Firefox has no extension service worker and wants its own add-on id.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
node -e '
const m = require("./manifest.json");
delete m.minimum_chrome_version;
m.background = { scripts: ["src/sites.js", m.background.service_worker] };
m.browser_specific_settings = {
  // The id is permanent once on addons.mozilla.org. 148: first with location.ancestorOrigins.
  gecko: { id: "biscuits@avekassy1.github.io", strict_min_version: "148.0", data_collection_permissions: { required: ["none"] } },
};
console.log(JSON.stringify(m, null, 2));
' > "$tmp/manifest.json"
cp "$out" "$firefox"
zip -q -X -j "$firefox" "$tmp/manifest.json"
cd ..
echo "$PWD/${out#../}"
echo "$PWD/${firefox#../}"
