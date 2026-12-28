#!/bin/sh
# Uploads a zip to the existing Edge Add-ons product and submits it for certification (Update API v1.1).
# Usage: EDGE_API_KEY=... EDGE_CLIENT_ID=... EDGE_PRODUCT_ID=... sh store/publish-edge.sh dist/name.zip
set -eu
: "${EDGE_API_KEY:?}" "${EDGE_CLIENT_ID:?}" "${EDGE_PRODUCT_ID:?}"
zip=$1
product=https://api.addons.microsoftedge.microsoft.com/v1/products/$EDGE_PRODUCT_ID
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

call() {
  curl -sS --fail-with-body --max-time 300 -H "Authorization: ApiKey $EDGE_API_KEY" -H "X-ClientID: $EDGE_CLIENT_ID" "$@"
}

# Starts an operation at $1 (the other arguments go to curl), then waits for it to succeed.
operation() {
  url=$1
  shift
  reply=$(call -D "$tmp/headers" "$@" "$url") || { echo "Request failed: $reply" >&2; return 1; }
  id=$(tr -d '\r' < "$tmp/headers" | awk 'tolower($1) == "location:" { print $2 }')
  [ -n "$id" ] || { echo "No operation ID in the reply: $reply" >&2; return 1; }
  tries=0
  while [ "$tries" -lt 60 ]; do
    reply=$(call "$url/operations/${id##*/}") || { echo "Status check failed: $reply" >&2; return 1; }
    case $(printf '%s\n' "$reply" | jq -r .status) in
      Succeeded) echo "$reply"; return 0 ;;
      InProgress) sleep 10; tries=$((tries + 1)) ;;
      *) break ;;
    esac
  done
  echo "Did not succeed: $reply" >&2
  return 1
}

operation "$product/submissions/draft/package" -X POST -H 'Content-Type: application/zip' -T "$zip"
operation "$product/submissions" -X POST -H 'Content-Type: application/json' -d '{"notes":"Source: https://github.com/avekassy1/biscuits"}'
