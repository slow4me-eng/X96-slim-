# X96 Slim local bridge

The bridge serves the dashboard and API from the same local origin. It is an experimental controller for the X96 Max Plus Ultra; diagnostics are read-only, with fixed allowlists for app launch and remote keys plus a single reversible UI-animation experiment.

## Recommended setup: host the bridge on the P30 Pro

### Requirements

- P30 Pro and X96 on the same trusted Wi-Fi
- X96 wireless ADB reachable at 192.168.1.5:5555 (the address and port previously used by Bugjaeger)
- Magisk root working on the X96
- Termux installed on the P30, using one official signing source

Install Termux on the P30 from one official source: GitHub Releases (https://github.com/termux/termux-app/releases/latest) or F-Droid (https://f-droid.org/packages/com.termux/). Do not mix APKs or plugins from different sources because their signing keys differ.

In Termux run this one-line setup command. It clones the project on first use and fast-forwards an existing checkout later:

```sh
pkg update -y && pkg install -y nodejs android-tools git && export PATH="$PREFIX/bin:$PATH" && if [ -d "$HOME/x96-slim/.git" ]; then cd "$HOME/x96-slim" && git pull --ff-only; else git clone https://github.com/slow4me-eng/X96-slim-.git "$HOME/x96-slim" && cd "$HOME/x96-slim"; fi
```

Then connect to the X96 and start the bridge:

```sh
cd "$HOME/x96-slim" && export PATH="$PREFIX/bin:$PATH" && "$PREFIX/bin/adb" connect 192.168.1.5:5555 && PATH="$PREFIX/bin:$PATH" X96_ADB_TARGET=192.168.1.5:5555 node bridge/server.js
```

If the TV shows an ADB/RSA authorization prompt, approve this P30. It is a separate ADB client identity from Bugjaeger, so it may ask once even though Bugjaeger already connects. Then approve the Magisk root request.

The bridge runs on the P30 and prints the P30's LAN address and a private pairing token. If Wi-Fi briefly drops, the bridge attempts one ADB reconnect when the next diagnostic/remote command encounters a transport failure. Open the printed `http://<P30-LAN-IP>:8765` address on the iPhone using the same Wi-Fi, then enter the token. The token is saved in `~/.x96-slim-token` inside Termux on the P30; retrieve it later with `cat ~/.x96-slim-token`.

### Optional: host directly on the X96

The original local-host mode is still supported. Install Termux on the X96, install Node.js and Git, clone the repo, then run `node bridge/server.js` without setting `X96_ADB_TARGET`.

Paste the pairing token into the dashboard and tap Pair & load device. The page uses tab-scoped session storage; closing the tab clears the token.

## Optional start after reboot

For the recommended P30-hosted mode, install Termux:Boot from the same signing source as Termux on the P30 and open the add-on once. Then run this in P30 Termux:

mkdir -p ~/.termux/boot && cp ~/x96-slim/bridge/termux-boot/start-x96-bridge ~/.termux/boot/start-x96-bridge && chmod +x ~/.termux/boot/start-x96-bridge

The boot script repeatedly checks the X96 ADB target (default 192.168.1.5:5555), waits until the X96 is reachable, then starts the bridge with X96_ADB_TARGET set. It appends output to ~/.x96-slim-bridge.log. First confirm a manual start works. Termux:Boot only runs scripts on device boot; it does not restart them whenever Termux is manually reopened. You can manually stop the server with Ctrl+C in the running Termux session. If the X96 IP/port changes, edit the boot script's X96_ADB_TARGET default.

## Available authenticated endpoints

- GET /api/overview - Android build, board platform, ABI and hardware properties
- GET /api/diagnostics - memory, /data storage, uptime, CPU identification and readable thermal sensors
- GET /api/apps - installed package names, disabled package inventory and enabled/disabled state for tracked TV apps
- GET /api/playback - YouTube and Play Services versions, default HOME activity, declared AV1/VP9/H.264/HEVC decoder families, codec XML names, Projectivy, Kodi and Chrome versions, current SmartTube stable/beta/F-Droid versions, and legacy package version if present
- GET /api/playback-log - at most 100 filtered recent media/codec/network log lines, with URLs and YouTube video IDs redacted
- GET /api/network - active IPv4 addresses, default route, Android DNS properties and Private DNS mode/hostname
- GET /api/firmware-preflight - read-only build/device properties, device-tree model and named block partitions
- GET /api/experiments - current fixed animation scale settings and saved rollback state
- POST /api/experiments/animations-half - save original settings on the P30 and apply the fixed 0.5x UI animation experiment
- POST /api/experiments/animations-restore - restore saved animation settings; the rollback file is retained if restoration fails
- POST /api/experiments/projectivy-home - set the already-installed Projectivy Home activity as default after saving the current Home component
- POST /api/experiments/home-restore - restore the saved original Home activity and verify it
- GET /api/performance-sample - read-only one-second CPU busy-time sample, load average and top CPU process snapshot
- POST /api/launch/youtube, /projectivy, /kodi, /chrome or current SmartTube IDs - launches only a fixed package from the allowlist; request body is rejected
- POST /api/remote/up, down, left, right, ok, enter, back, home, menu, playpause, volumeup, volumedown or mute - sends a fixed Android key code; body rejected, token required

GET /health is an unauthenticated liveness check and reveals no token or device details.

## Security limitations

- The bridge listens on the LAN. Do not forward port 8765 from your router.
- The local HTTP connection is not encrypted; use only a trusted private Wi-Fi network.
- No CORS is enabled. The hosted Render preview is not the controller; open the local bridge URL instead.
- Only the dashboard entry page is served. bridge/server.js, hidden files and the pairing-token file are not served.
- The server exposes no arbitrary shell, app install/uninstall, app data clearing, bootloader, firmware flash, partition or reset commands. The only settings/launcher mutations are two explicitly user-triggered fixed experiments: 0.5x UI animation scales and setting the fixed Projectivy package as default Home. Exact prior values/components are saved outside the web root on the P30 with dedicated restore endpoints. The CPU performance sample is read-only. SmartTube launch actions accept only current official package IDs; the old com.teamsmart.videomanager.tv package is listed for inspection only, never launched. The four named app-launch routes are fixed package mappings, reject request bodies and are available only after authenticated same-origin requests.
- The bridge is running on the owner's physical P30-to-X96 setup and has been observed returning live device identity, diagnostics and remote Magisk UID 0. Hardware-dependent experiments still require on-device before/after validation.
