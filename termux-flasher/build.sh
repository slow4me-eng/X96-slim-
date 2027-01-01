#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

cd "$(dirname "$0")"

if [ "$(uname -m)" != "aarch64" ]; then
  echo "This build script is for ARM64 Android phones." >&2
  exit 1
fi

if ! command -v cargo >/dev/null 2>&1 || ! command -v clang >/dev/null 2>&1; then
  echo "Installing required Termux build tools..."
  pkg update -y
  pkg install -y rust clang make pkg-config
fi

echo "Building native ARM64 Android flasher (no firmware will be written)..."
CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}" cargo build --release
echo
echo "Build complete:"
echo "  $PWD/target/release/x96-amlogic-flash"
echo
echo "Safe commands:"
echo "  su -c '$PWD/target/release/x96-amlogic-flash devices'"
echo "  su -c '$PWD/target/release/x96-amlogic-flash probe'"
