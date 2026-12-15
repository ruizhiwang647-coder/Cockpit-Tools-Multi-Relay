#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin ]]; then
  printf 'This build requires macOS and the Xcode toolchain.\n' >&2
  exit 1
fi

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
repo_root="$PWD"
target="universal-apple-darwin"
rust_toolchain="1.100.0"

for executable in node npm rustup xcrun hdiutil codesign ditto; do
  if ! command -v "$executable" >/dev/null; then
    printf 'Required command missing - %s\n' "$executable" >&2
    exit 1
  fi
done
node -e 'if (+process.versions.node.split(".")[0] < 22) process.exit(1)' ||
  { printf 'Node.js 22 or later is required.\n' >&2; exit 1; }

SDKROOT="$(xcrun --sdk macosx --show-sdk-path)"
xcrun --find swift >/dev/null
export SDKROOT
export RUSTUP_TOOLCHAIN="$rust_toolchain"
rustup toolchain install "$rust_toolchain" --profile minimal
rustup target add --toolchain "$rust_toolchain" aarch64-apple-darwin x86_64-apple-darwin

version="$(node -p "require('./package.json').version")"
product="$(node -p "require('./src-tauri/tauri.conf.json').productName")"
identifier="$(node -p "require('./src-tauri/tauri.conf.json').identifier")"
export CARGO_TARGET_DIR="$repo_root/target"
export APPLE_SIGNING_IDENTITY="${APPLE_SIGNING_IDENTITY:--}"
npm ci --prefer-offline --no-audit --no-fund
node scripts/tauri.cjs build --ci --target "$target" --bundles app \
  --config src-tauri/tauri.multi-relay-macos.conf.json -- --locked

app="$CARGO_TARGET_DIR/$target/release/bundle/macos/$product.app"
plist="$app/Contents/Info.plist"
main="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$plist")"
[[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$plist")" == "$version" ]]
[[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$plist")" == "$identifier" ]]
xcrun lipo -verify_arch arm64 x86_64 "$app/Contents/MacOS/$main"
xcrun lipo -verify_arch arm64 x86_64 "$app/Contents/MacOS/cockpit-cli-bundled"
"$app/Contents/MacOS/cockpit-cli-bundled" --version

stage="$(mktemp -d "${TMPDIR:-/tmp}/cockpit-macos-stage.XXXXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
ditto "$app" "$stage/$product.app"
ln -s /Applications "$stage/Applications"
output="$repo_root/target/mac-release/${product// /-}-$version-macOS-universal.dmg"
node scripts/release/package-local-dmg.cjs --stage "$stage" --output "$output"
