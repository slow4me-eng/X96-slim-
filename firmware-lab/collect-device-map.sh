#!/data/data/com.termux/files/usr/bin/bash
# Read-only X96 firmware/hardware inventory. No reboot, erase, install or writes.
set -euo pipefail

ADB_BIN="${ADB_BIN:-${PREFIX:-/data/data/com.termux/files/usr}/bin/adb}"
TARGET="${X96_ADB_TARGET:-192.168.1.5:5555}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="${1:-$HOME/x96-device-map-$STAMP.txt}"

if [ ! -x "$ADB_BIN" ]; then ADB_BIN="$(command -v adb || true)"; fi
if [ -z "${ADB_BIN:-}" ] || [ ! -x "$ADB_BIN" ]; then
  echo "adb executable not found. Install Termux android-tools or set ADB_BIN." >&2
  exit 1
fi

"$ADB_BIN" connect "$TARGET" >/dev/null
STATE="$("$ADB_BIN" -s "$TARGET" get-state 2>/dev/null || true)"
if [ "$STATE" != "device" ]; then
  echo "X96 is not available as an authorized ADB device: $TARGET ($STATE)" >&2
  exit 1
fi

ROOT_ID="$("$ADB_BIN" -s "$TARGET" shell su -c id 2>/dev/null | tr -d '\r' || true)"
case "$ROOT_ID" in *"uid=0"*) ;; *) echo "Magisk root not available/approved. Got: $ROOT_ID" >&2; exit 1 ;; esac

root() {
  "$ADB_BIN" -s "$TARGET" shell su -c "$1" 2>&1 | tr -d '\r' || true
}

{
  echo "X96 OVERDRIVE — READ-ONLY DEVICE MAP"
  echo "Captured: $(date -Iseconds)"
  echo "ADB target: $TARGET"
  echo "Root check: $ROOT_ID"
  echo
  echo "=== ANDROID / BOARD PROPERTIES ==="
  root 'for p in ro.product.manufacturer ro.product.brand ro.product.model ro.product.device ro.product.board ro.board.platform ro.hardware ro.boot.hardware ro.build.fingerprint ro.build.display.id ro.build.version.release ro.build.version.sdk ro.build.version.incremental ro.build.type ro.product.cpu.abi ro.product.cpu.abilist ro.build.ab_update ro.boot.slot_suffix ro.boot.verifiedbootstate ro.boot.flash.locked ro.bootloader; do echo "$p=$(getprop "$p")"; done'
  echo
  echo "=== DEVICE TREE MODEL / COMPATIBLE ==="
  root 'for f in /proc/device-tree/model /proc/device-tree/compatible; do echo "--- $f"; if [ -r "$f" ]; then tr "\\000" "," < "$f"; echo; else echo unavailable; fi; done'
  echo
  echo "=== CPU ==="
  root 'grep -E "^(Processor| model name|CPU architecture|CPU implementer|CPU part|Hardware|Revision)" /proc/cpuinfo | head -n 80'
  echo
  echo "=== MEMORY ==="
  root 'cat /proc/meminfo | head -n 25'
  echo
  echo "=== STORAGE / FILESYSTEM CAPACITY ==="
  root 'df -h /data /system /vendor /metadata /storage/emulated/0 2>&1'
  echo
  echo "=== PARTITIONS: BY-NAME LINKS ==="
  root 'for d in /dev/block/by-name /dev/block/platform/*/by-name; do if [ -d "$d" ]; then echo "--- $d"; ls -l "$d"; fi; done'
  echo
  echo "=== BLOCK DEVICES ==="
  root 'cat /proc/partitions'
  echo
  echo "=== DEVICE MAPPER / DYNAMIC PARTITION INFORMATION ==="
  root 'ls -l /dev/block/mapper 2>&1; if command -v lpdump >/dev/null 2>&1; then lpdump 2>&1; else echo "lpdump not installed"; fi'
  echo
  echo "=== MOUNTS ==="
  root 'cat /proc/mounts'
  echo
  echo "=== BOOT / KERNEL ==="
  root 'uname -a; echo "--- cmdline"; cat /proc/cmdline; echo "--- boot props"; getprop | grep -Ei "boot|slot|vbmeta|verified|verity|dynamic|super|avb"'
  echo
  echo "=== WIFI / SDIO / MODULE NAMES (no MAC addresses) ==="
  root 'echo "--- sdio"; ls -la /sys/bus/sdio/devices 2>&1; echo "--- modules"; ls /vendor/lib/modules /vendor_dlkm/lib/modules /system/lib/modules 2>/dev/null'
  echo
  echo "=== THERMAL SENSOR NAMES / READINGS ==="
  root 'for z in /sys/class/thermal/thermal_zone*; do [ -e "$z" ] || continue; printf "%s " "$z"; cat "$z/type" 2>/dev/null | tr "\\n" " "; cat "$z/temp" 2>/dev/null; done'
  echo
  echo "=== ROOT / SELINUX ==="
  root 'id; getenforce 2>&1; mount | grep -E " /(system|vendor|product|odm)( |/)"'
  echo
  echo "=== END OF READ-ONLY REPORT ==="
} > "$OUT"

echo "Saved read-only report: $OUT"
echo "No device settings, applications, boot files or partitions were changed."
