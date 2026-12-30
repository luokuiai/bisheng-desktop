#!/bin/bash
set -euo pipefail

if [[ $# -ne 3 || ( "$1" != arm64 && "$1" != x64 ) ]]; then
  echo 'Usage: package-signed-macos.sh <arm64|x64> <builder-config> <output-dir>' >&2
  exit 2
fi

arch=$1
config=$2
output_dir=$3

# electron-builder skips signing on pull_request events unless this is set.
# This wrapper is only used when a Developer ID signature is mandatory.
export CSC_FOR_PULL_REQUEST=true

for credential in CSC_LINK CSC_KEY_PASSWORD APPLE_ID APPLE_APP_SPECIFIC_PASSWORD APPLE_TEAM_ID; do
  if [[ -z "${!credential:-}" ]]; then
    echo "::error::Missing macOS signing credential: $credential" >&2
    exit 1
  fi
done

if [[ ! "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]; then
  echo '::error::APPLE_TEAM_ID must be a 10-character Apple Developer Team ID' >&2
  exit 1
fi

node scripts/verify/verify-target.mjs darwin "$arch"

signing_dir=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/dtt-signing.XXXXXXXX")
signing_keychain=''
keychain_list=''
cleanup_signing() {
  local status=$?
  local -a restore_command=(security list-keychains -d user -s)
  if [[ -f "$keychain_list" ]]; then
    while IFS= read -r keychain; do
      [[ -z "$keychain" ]] || restore_command+=("$keychain")
    done < "$keychain_list"
    "${restore_command[@]}" || status=1
  fi
  if [[ -n "$signing_keychain" ]]; then
    security delete-keychain "$signing_keychain" || status=1
  fi
  rm -rf -- "$signing_dir" || status=1
  exit "$status"
}
trap cleanup_signing EXIT

RUNNER_TEMP="$signing_dir" GITHUB_OUTPUT="$signing_dir/outputs" \
  node scripts/release/prepare-macos-signing-keychain.mjs
unset CSC_LINK CSC_KEY_PASSWORD
while IFS= read -r entry; do
  case "$entry" in
    keychain=*) signing_keychain=${entry#*=} ;;
    keychain_list=*) keychain_list=${entry#*=} ;;
  esac
done < "$signing_dir/outputs"
if [[ ! -f "$signing_keychain" || ! -f "$keychain_list" ]]; then
  echo '::error::Incomplete temporary macOS signing keychain' >&2
  exit 1
fi
export CSC_KEYCHAIN="$signing_keychain"

npx --no-install electron-builder --mac "--$arch" --publish never \
  --config "$config" "--config.directories.output=$output_dir" \
  "--config.mac.identity=$APPLE_TEAM_ID" --config.mac.type=distribution --config.mac.notarize=true

shopt -s nullglob
apps=("$output_dir"/mac*/*.app)
if [[ ${#apps[@]} -ne 1 ]]; then
  echo "::error::Expected exactly one packaged macOS app under $output_dir" >&2
  exit 1
fi

app_path=${apps[0]}
codesign --verify --deep --strict --verbose=2 "$app_path"
signature=$(codesign --display --verbose=4 "$app_path" 2>&1)
if ! grep -q '^Authority=Developer ID Application:' <<< "$signature" ||
   ! grep -Fxq "TeamIdentifier=$APPLE_TEAM_ID" <<< "$signature"; then
  echo '::error::Packaged app is not signed by the configured Developer ID Application team' >&2
  exit 1
fi
xcrun stapler validate "$app_path"
