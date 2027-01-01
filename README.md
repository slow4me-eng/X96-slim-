# X96 Slim / Overdrive

An iPhone-friendly control dashboard for the X96 Max Plus Ultra.

## Current status
- Static dashboard deployed separately from the device bridge.
- Device profile is based on information confirmed by the owner: slimBOXtv ATV 11.20, Android 11, Amlogic platform `sc2`, ARM64, approximately 4 GB RAM, and working Magisk root (`uid=0`).
- The browser UI does not directly execute ADB commands.
- A restricted, authenticated LAN bridge must be installed on the X96 before live control is enabled.

## Security model
- Never expose the local bridge to the public internet.
- Require pairing/authentication and explicit confirmation for every state-changing action.
- Do not provide one-tap firmware flashing, bootloader unlock, partition writes, or factory reset.
- The web UI must never imply that a command ran unless the bridge confirms it.

## Deploy
This repository is configured as a static site. Publish the repository root with no build command.
