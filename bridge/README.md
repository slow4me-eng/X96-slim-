# Local bridge setup (experimental)

The static Render site is a preview. For actual device control, the dashboard and API must share the same local origin, so the bridge serves the repository's `index.html` on the X96 itself.

## Current limitations
This bridge currently exposes read-only device overview, diagnostics, and third-party app listing. It does not install apps, change settings, or execute arbitrary commands. Root is invoked only for fixed, hard-coded read-only commands. Do not expose port 8765 outside your private Wi-Fi.

## Requirements
- X96 Slimbox device with working Magisk root
- Termux installed on the X96 (Node.js package available)
- Repository files copied to the X96, with `index.html` at the project root and this script at `bridge/server.js`

## Start
In Termux, install Node.js, place the project files under `~/x96-slim`, then run:
```sh
pkg update
pkg install nodejs
cd ~/x96-slim
node bridge/server.js
```
Approve the Magisk root prompt if one appears. The bridge prints the X96's LAN address and a random pairing token. Keep the token private. On the iPhone, open `http://X96-LAN-IP:8765` while connected to the same Wi-Fi.

The token is required in the `X-X96-Token` header for API calls. Do not paste it into public chats or commit it to GitHub. The current web UI still needs its pairing/API controls wired before it can show live results.

## Security
- LAN-only use; no router port forwarding.
- Token is generated locally and saved in `bridge/pairing-token`.
- Never commit the generated token.
- Firmware flashing, bootloader unlock, partition writes, reset, and arbitrary shell are intentionally not exposed.
