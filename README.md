# X96 Slim / Overdrive

An iPhone-friendly, same-origin local dashboard for the X96 Max Plus Ultra. The primary goal is improving the actual TV-box experience: stable long-form YouTube playback, a better launcher, a cleaner Kodi setup, compatible streaming apps, and measured performance tuning.

## Observed YouTube symptom

The owner reports that Shorts play in YouTube for Android TV, long-form videos fail in that app, and the same long videos play in Chrome. SmartTube previously failed to open. The root cause is not yet known; the intended next step is to capture app/player/codec/network logs after reproducing the failure, then compare the same video in Chrome.

## Confirmed device profile

- Firmware reported by the owner: slimBOXtv ATV 11.20
- Android 11; platform property sc2; ARM64
- Approximately 4 GB RAM and 64 GB-class storage (exact board revision still needs confirmation)
- Magisk root verified by su -c id returning uid=0(root)

## Current architecture

- Render hosts a public preview only: https://x96-slim-overdrive.onrender.com
- Recommended: the P30 Pro runs the local bridge and connects to the X96 at 192.168.1.5:5555 through ADB. The X96 does not need Termux or project files installed.
- Open the P30's local URL printed by the bridge, for example http://192.168.x.x:8765, from the iPhone on the same Wi-Fi. The public HTTPS preview cannot call the local HTTP bridge.
- The browser stores the pairing token in tab-scoped sessionStorage; it is not stored in GitHub or sent to Render.

## Read-only features

- Live Android build, board platform, ABI and hardware properties
- Memory, /data storage, uptime and readable thermal sensors
- Full installed package inventory plus enabled/disabled status and presence checks for YouTube TV, Projectivy, Kodi, Chrome and SmartTube
- Filtering package names in the dashboard
- Read-only playback checks for YouTube TV, Play Services, Projectivy, Kodi, Chrome and SmartTube versions, default HOME handler, declared AV1/VP9/H.264/HEVC decoder families and codec declarations
- On-demand filtered playback, codec and network-log capture for diagnosing long-video errors (URL/video-ID redaction; bounded output)
- Network path inspection: IPv4 addresses, default route, DNS properties and Private DNS status
- Network path inspection: IPv4 addresses, gateway route, DNS properties and Private DNS mode
- Read-only firmware preflight with device-tree model, build fingerprint, board properties and named partitions
- User-triggered launch controls for allowlisted YouTube TV, Projectivy, Kodi, Chrome and current SmartTube package IDs
- iPhone TV remote for arrows, Select, Back, Home, Menu, Play/Pause and volume
- Legacy SmartTube package ID is flagged for source verification and is never launched
- Exporting a local JSON AI lab report with overview, diagnostics, apps, playback, network, firmware preflight, experiment state and the last filtered playback log
- Optional 30-second live-health refresh while the local dashboard tab is open
- Reversible UI animation experiment: records the three original Android global animation scales on the P30, applies a fixed 0.5x profile, verifies it, and exposes a restore action
- Reversible Projectivy Home experiment: saves the currently selected Home activity on the P30, makes the installed Projectivy activity the Home launcher, verifies it, and exposes a restore action
- Read-only one-second CPU busy-time/load-average/top-process sample for before/after comparison

The local bridge uses fixed, allowlisted commands through Magisk su (directly on the X96 or via the P30's ADB client). Diagnostics are read-only. State-changing actions are limited to user-triggered launches of fixed allowlisted apps, fixed remote key events, and one reversible UI animation experiment. The animation experiment changes only three fixed Android global animation scales; it saves the exact original values on the P30 before applying 0.5x, validates the result, and keeps the rollback file if restoration is incomplete. The Projectivy experiment changes only the default Home activity to the fixed installed Projectivy package after saving the previous Home component; it verifies the result and exposes a restore action. Neither experiment alters CPU/GPU clocks, drivers, firmware or partitions. There is no arbitrary shell, install/uninstall, app clearing, settings modification, firmware flashing, partition write, bootloader unlock, or factory-reset API.

## Security model

- The bridge binds to the private LAN on port 8765; do not use router port forwarding.
- GET /api/experiments reports animation scales, current Home activity and rollback state; POST /api/experiments/animations-half and /animations-restore manage the fixed animation test; POST /api/experiments/projectivy-home and /home-restore manage the fixed Projectivy Home test. All routes require the pairing token, POST actions reject request bodies, and no arbitrary command string is accepted.
- The pairing token is 256-bit random data and is saved at ~/.x96-slim-token outside the served project directory with restrictive file permissions.
- Only / and /index.html are served. Bridge source, hidden files and token files are not web-accessible.
- API access requires X-X96-Token; token comparison uses a constant-time comparison.
- No CORS access is enabled. Host and Origin checks reject untrusted hostnames and cross-origin browser requests (including common DNS-rebinding patterns). The dashboard and API must be opened from the same local origin.
- The local HTTP link is not encrypted. Use only a trusted private Wi-Fi network; never use public Wi-Fi for pairing.

## Recommended setup: host the bridge on the P30 Pro

1. Install Termux on the P30 from the official GitHub releases or F-Droid, using one source consistently. Official Termux downloads: https://github.com/termux/termux-app/releases/latest.
2. In Termux run this setup command (it clones the repository on first use and fast-forwards it later):

```sh
pkg update -y && pkg install -y nodejs android-tools git && if [ -d "$HOME/x96-slim/.git" ]; then cd "$HOME/x96-slim" && git pull --ff-only; else git clone https://github.com/slow4me-eng/X96-slim-.git "$HOME/x96-slim" && cd "$HOME/x96-slim"; fi
```

3. Connect to the X96 and start the bridge:

```sh
cd "$HOME/x96-slim" && export PATH="$PREFIX/bin:$PATH" && "$PREFIX/bin/adb" connect 192.168.1.5:5555 && PATH="$PREFIX/bin:$PATH" X96_ADB_TARGET=192.168.1.5:5555 node bridge/server.js
```

4. If the TV shows an ADB/RSA authorization prompt, approve the P30. This is a separate ADB client identity from Bugjaeger, so it may require a one-time approval. Then approve the Magisk root request.
5. Copy the token printed in Termux and open the P30's LAN URL on the iPhone using the same trusted Wi-Fi. If generated earlier, retrieve it with `cat ~/.x96-slim-token`.

The P30-hosted bridge has now been observed running on the physical setup: ADB device detection, remote Magisk UID 0 verification, local dashboard load and live pairing succeeded. Keep Termux running while using the dashboard. No Termux app or project files are required on the X96.

The original local-X96 mode remains supported: install Termux and Node.js on the X96 and start `node bridge/server.js` without setting `X96_ADB_TARGET`.

## Optional automatic start

For hands-off startup on the P30 after reboot, install Termux:Boot from the same signing source as Termux (official project: https://github.com/termux/termux-boot), open Termux:Boot once, then in P30 Termux run: mkdir -p ~/.termux/boot && cp ~/x96-slim/bridge/termux-boot/start-x96-bridge ~/.termux/boot/start-x96-bridge && chmod +x ~/.termux/boot/start-x96-bridge. The script retries the saved X96 ADB target (default 192.168.1.5:5555) until reachable, then starts the P30-hosted bridge and logs to ~/.x96-slim-bridge.log. This is optional; first verify a manual start. If the X96 IP/port changes, edit X96_ADB_TARGET in the boot script before using it.

## SmartTube security note

The installed-package inventory can reveal the legacy SmartTube ID com.teamsmart.videomanager.tv. The project maintainer announced a signing-key security incident and a move to new package IDs in late 2025. The old ID may represent a genuine older installation or an untrusted repack; do not assume either without checking its source. Use only the official SmartTube project releases and do not update through APK mirror sites.

## Experiment workflow

1. Pair the dashboard and refresh a baseline.
2. Export the AI lab report and attach the JSON here when you want ChatGPT to analyze the full device state.
3. Run only one experiment at a time; compare responsiveness and readings before and after.
4. Use Restore original values to roll back the half-speed UI experiment.
5. The 30-second auto-refresh only updates the open browser tab. It does not stream data into ChatGPT or run when the browser is suspended.

## Firmware and codec research

The official X96 Max Plus Ultra device page still lists slimBOXtv 11.52 (1 May 2025) for S905X4/Mali-G31 MP2. A separate mainline Linux project lists the X96 Max Plus Ultra (S905X4, 100M Ethernet) among tested TV boxes and documents Debian/Ubuntu images booting with vendor U-Boot; however, its own compatibility notes say this model's Wi-Fi does not work and all S905X4 boxes have no sound. Treat it as a lab-only alternate OS, not a better TV firmware. Its standard boot flow uses external USB/SD media and the reset/update button; because the owner has no PC, EtchDroid may be able to write a modern Linux image from Android to a USB flash drive or USB SD-card adapter, but the P30/OTG setup is not yet tested and the image's Wi-Fi/audio limitations remain. A recovery plan must be proven first. Do not run any reboot update, recovery, or boot commands until then. Its 11.52 changelog entries are general system/app/launcher updates; they do not claim a YouTube long-form or decoder fix. The 11.50 notes add Wi-Fi Private DNS/IPv6 controls, and 11.23 adds Cloudflare DNS configuration. This makes collecting network/DNS evidence and playback logs a better next step than flashing on speculation. Official pages: https://slimboxtv.ru/x96max-plus-ultra/ and https://slimboxtv.ru/spisok_izmeneniy/.

Codec reports for S905X4-based boxes are not fully consistent: a review of the related X96 X4 reported AV1 playback issues with its firmware, while a different S905X4 device review reported AV1 playback working. These are not tests of this exact X96 Max Plus Ultra firmware. This is why the dashboard reports codec declarations and runtime logs instead of assuming silicon capability guarantees the active firmware path.

## Safety and upgrade sequence

1. Pair read-only and capture a baseline.
2. Investigate long-form YouTube failure before changing codecs, firmware or system packages.
3. Tune the launcher and Kodi based on actual device behavior.
4. Consider only reversible app/settings changes with explicit confirmation.
5. Firmware changes require exact board identification, complete backups and a credible recovery route. No automatic flash operation will be provided.
