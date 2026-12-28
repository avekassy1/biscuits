#!/bin/sh
# Uploads a zip to the existing Chrome Web Store item and submits it for review (API v2).
# Usage: CWS_TOKEN=... CWS_PUBLISHER_ID=... CWS_EXTENSION_ID=... sh store/publish.sh dist/name.zip
set -eu
: "${CWS_TOKEN:?}" "${CWS_PUBLISHER_ID:?}" "${CWS_EXTENSION_ID:?}"
zip=$1
api=https://chromewebstore.googleapis.com
item=publishers/$CWS_PUBLISHER_ID/items/$CWS_EXTENSION_ID

call() {
  curl -sS --fail-with-body --max-time 300 -H "Authorization: Bearer $CWS_TOKEN" "$@"
}

reply=$(call -X POST -T "$zip" "$api/upload/v2/$item:upload") || { echo "Upload failed: $reply" >&2; exit 1; }
state=$(printf '%s\n' "$reply" | jq -r .uploadState)
tries=0
while [ "${state%IN_PROGRESS}" != "$state" ] && [ "$tries" -lt 30 ]; do
  sleep 10
  tries=$((tries + 1))
  reply=$(call "$api/v2/$item:fetchStatus") || { echo "Status check failed: $reply" >&2; exit 1; }
  state=$(printf '%s\n' "$reply" | jq -r .lastAsyncUploadState)
done
[ "$state" = SUCCEEDED ] || { echo "Upload did not succeed: $reply" >&2; exit 1; }

reply=$(call -X POST "$api/v2/$item:publish") || { echo "Submission failed: $reply" >&2; exit 1; }
echo "$reply"
case $(printf '%s\n' "$reply" | jq -r .state) in
  PENDING_REVIEW | PUBLISHED | PUBLISHED_TO_TESTERS | STAGED) ;;
  *) echo "Submission was not accepted." >&2; exit 1 ;;
esac
