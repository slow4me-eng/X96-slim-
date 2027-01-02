# Overdrive Home

An initial Android TV launcher prototype for the X96 Max Plus Ultra project.

## Current prototype

- Android 11-compatible target (API 30), arm64 handled by Android packaging
- Dark charcoal / graphite visual system with a restrained cyan focus state
- D-pad navigation and OK-to-launch app cards
- Discovers installed launchable apps rather than bundling third-party streaming APKs
- Quick links to Android Settings, Wi-Fi settings and Device Info
- No root, system partition, kernel, bootloader or partition writes
- Does not force the TV display to stay awake

This is a user-installable launcher APK, not a custom firmware image. It does not wipe or replace the existing slimBOXtv installation.

## Build

The GitHub Actions workflow `.github/workflows/overdrive-home-build.yml` builds a debug APK and publishes it as `overdrive-home-debug-apk`.

To build locally in an Android SDK environment:

```sh
cd overdrive-home
gradle --no-daemon clean assembleDebug
```

Output: `app/build/outputs/apk/debug/app-debug.apk`

## Safe first-install test

Install as an ordinary app first. Do not select it as the default Home app until the remote-navigation and app-launch behavior has been tested.

With ADB connected to the box:

```sh
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Open Overdrive Home from the app drawer. Test every app tile, D-pad directions, OK, Back, Menu, Settings, Wi-Fi settings, sleep/wake and cold boot.

## Rollback

If it has not been selected as the default Home app, close it or uninstall it.

If it has been selected as Home, choose the previous launcher in Android Settings -> Apps -> Default apps -> Home app (wording varies by firmware), then uninstall Overdrive Home.

Do not remove the stock launcher or modify privileged system packages.

## Known prototype limitations

- Debug-signed APK; a separate stable release signing key must be managed before production updates.
- Initial layout is intentionally simple and has not yet been validated on the owner's physical TV resolution/remote.
- The system section exposes Android Settings shortcuts only; it is not a custom Settings replacement.
- No claims of zero bugs; hardware testing and accessibility review are pending.
