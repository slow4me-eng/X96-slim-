# X96 Slim local bridge

The bridge serves the dashboard and API from the same local origin. It is an experimental, read-only controller for the X96 Max Plus Ultra.

## Requirements

- Android TV box with working Magisk root
- Termux v0.118.0 or newer installed on the X96 from GitHub Releases or F-Droid (use one source consistently)
- Node.js installed inside Termux
- Repository files copied to ~/x96-slim

## Install and start

Install Termux from one official source only: GitHub Releases (https://github.com/termux/termux-app/releases/latest) or F-Droid (https://f-droid.org/packages/com.termux/). Do not mix APKs or plugins from different sources because their signing keys differ. Termux v0.118.0 or newer is recommended by its maintainers.

In Termux run this one-line setup command. It clones the repository the first time and fast-forwards the existing checkout on later runs:

```sh
pkg update -y && pkg install -y nodejs git && if [ -d "$HOME/x96-slim/.git" ]; then cd "$HOME/x96-slim" && git pull --ff-only; else git clone https://github.com/slow4me-eng/X96-slim-.git "$HOME/x96-slim" && cd "$HOME/x96-slim"; fi && node bridge/server.js
```

To update after the initial installation, stop the running server with Ctrl+C, then run:

```sh
cd ~/x96-slim && git pull --ff-only && node bridge/server.js
```

Approve the Magisk root prompt if one appears. On first start, the bridge generates a 256-bit pairing token and saves it to ~/.x96-slim-token in the Termux home directory, outside the web-served project. The terminal prints the token once when generated. Keep it private. If the bridge has already been started before and the token is not known, retrieve it locally in Termux with: cat ~/.x96-slim-token.

The terminal also prints the X96 LAN address. On the iPhone, join the same trusted Wi-Fi network and open http://<X96-LAN-IP>:8765.

Paste the pairing token into the dashboard and tap Pair & load device. The page uses tab-scoped session storage; closing the tab clears the token.

## Optional start after reboot

Install Termux:Boot from the same signing source as Termux and open the add-on once. Then run this in Termux:

mkdir -p ~/.termux/boot && cp ~/x96-slim/bridge/termux-boot/start-x96-bridge ~/.termux/boot/start-x96-bridge && chmod +x ~/.termux/boot/start-x96-bridge

The boot script runs the Node bridge and appends its output to ~/.x96-slim-bridge.log. First confirm that a manual start works. Termux:Boot only runs scripts on device boot; it does not restart them whenever Termux is manually reopened. You can manually stop the server with Ctrl+C in the running Termux session.

## Available authenticated endpoints

- GET /api/overview - Android build, board platform, ABI and hardware properties
- GET /api/diagnostics - memory, /data storage, uptime, CPU identification and readable thermal sensors
- GET /api/apps - installed package names plus presence checks for YouTube TV, Projectivy Launcher, Kodi and Chrome
- GET /api/playback - YouTube and Play Services versions, default HOME activity, declared AV1/VP9/H.264/HEVC decoder families, codec XML names, current SmartTube stable/beta/F-Droid versions, and legacy package version if present
- GET /api/playback-log - at most 100 filtered recent media/codec/network log lines, with URLs and YouTube video IDs redacted
- GET /api/network - active IPv4 addresses, default route, Android DNS properties and Private DNS mode/hostname
- GET /api/firmware-preflight - read-only build/device properties, device-tree model and named block partitions
- POST /api/launch/youtube, /projectivy, /kodi, /chrome or current SmartTube IDs - launches only a fixed package from the allowlist; request body is rejected
- POST /api/remote/up, down, left, right, ok, enter, back, home, menu, playpause, volumeup, volumedown or mute - sends a fixed Android key code; body rejected, token required

GET /health is an unauthenticated liveness check and reveals no token or device details.

## Security limitations

- The bridge listens on the LAN. Do not forward port 8765 from your router.
- The local HTTP connection is not encrypted; use only a trusted private Wi-Fi network.
- No CORS is enabled. The hosted Render preview is not the controller; open the local bridge URL instead.
- Only the dashboard entry page is served. bridge/server.js, hidden files and the pairing-token file are not served.
- The server exposes no arbitrary shell, write, app install/uninstall, app data clearing, bootloader, firmware flash, partition or reset commands. SmartTube launch actions accept only current official package IDs; the old com.teamsmart.videomanager.tv package is listed for inspection only, never launched. The four named app-launch routes are fixed package mappings, reject request bodies and are available only after authenticated same-origin requests.
- The bridge is not yet installed or validated on the physical X96. Pairing must succeed before its output is trusted.
