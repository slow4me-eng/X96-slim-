# X96 Overdrive firmware lab

## Target device

- Retail model: X96 Max Plus Ultra
- Live board platform reported by Android: sc2
- Firmware reported by owner: slimBOXtv ATV 11.20 / Android 11
- Architecture reported: ARM64
- Root: Magisk verified over wireless ADB
- SoC target to verify from live fingerprint/device tree: Amlogic S905X4 / Meson SC2
- RAM: approximately 4 GB reported by Android
- Storage: approximately 64 GB class, but confirm exact eMMC and board revision from live preflight

Do not infer board revision, Wi-Fi module, RAM type, eMMC geometry, Ethernet PHY or bootloader version from the retail model alone. Compare the live /proc/device-tree/model, build fingerprint, board properties and named partitions.

## Track A - remain on Android, build an Overdrive software layer

This is the preferred first path because the owner wants a TV device with Android apps and remote-friendly streaming.

1. Complete baseline capture: overview, RAM/storage, CPU snapshot, thermal sensors, installed/disabled packages, YouTube and Play Services versions, codec declarations, filtered playback log and DNS/network properties.
2. Diagnose the long-form YouTube failure before changes. Reproduce the same long video in YouTube TV and Chrome; capture filtered logs for each run.
3. Build reversible Android-side tweaks one at a time. Every write must have a fixed allowlist, an exact pre-change snapshot, a verification step and a rollback.
4. Only after the measured software layer is stable, compare the device-matched slimBOX release and build a separate backup/recovery plan.

The current X96-specific slimBOX page lists version 11.52 dated 2025-05-01 for S905X4 / Mali-G31 MP2 and identifies its base as X96Max_Plus_Ultra_20240531-2011. This is a candidate update, not proof that it fixes the YouTube fault. Verify the live fingerprint and exact board revision before considering it.

## Track B - external-media mainline Linux trial

A promising alternative is devmfc/debian-on-amlogic. Its README explicitly lists the X96 Max Plus Ultra (S905X4, 100M Ethernet) in its tested-box list, identifies S905X4 as Meson SC2, and documents Debian Trixie / Ubuntu images using a mainline Linux LTS kernel and the vendor U-Boot.

Important limitations:
- This is Debian/Ubuntu, not a new Android TV ROM.
- The upstream README explicitly lists **X96 Max Plus Ultra Wi-Fi as not working** and **all S905X4 boxes as having no sound**. That makes this a poor candidate for replacing Android on the main TV setup unless external Ethernet and a separate audio path are available and verified.
- The documented standard boot flow uses USB or SD media and the box reset/update button.
- The documented project says the reset/update button is needed for normal boots, unless a different boot path is used.
- Video acceleration, DRM/Widevine, Wi-Fi, Bluetooth, HDMI audio, remote-control support and suspend behavior must each be tested; do not assume Android TV feature parity.
- Keep internal eMMC and the Android firmware untouched during the first trial.
- Do not use reboot update, flash tools, partition writers, bootloader environment changes or internal-storage installers until the exact recovery method is confirmed.

Alternative model databases:
- ophub/amlogic-s9xxx-armbian and ophub/amlogic-s9xxx-openwrt contain entries for X96-Max-Plus-Ultra / S905X4 / SC2, including a named device tree. These are references to compare against live board data, not interchangeable firmware images.

## No-PC media-writing option to investigate

EtchDroid is an Android image writer that supports USB flash drives and USB SD-card adapters, and supports modern Debian/Ubuntu images. It does not write to the phone's internal SD slot and does not list USB hubs or external SSDs as supported. A P30 Pro + USB-C OTG adapter + USB SD reader may therefore be a PC-free way to prepare removable boot media, but this exact P30/adapter/card combination has not been tested. Official project: https://github.com/EtchDroid/EtchDroid. Do not write an image yet: first decide whether the Linux image's missing Wi-Fi and S905X4 audio are acceptable, verify the selected image checksum, and keep the internal eMMC untouched.

## Build gates

No firmware build or install is authorized by this document. Before producing any flashable image, the lab must have:

1. Exact board and Wi-Fi module identified from the live device.
2. Exact firmware fingerprint and partition map archived.
3. Verified complete backups and a known-good restore route.
4. A matching image for the actual board revision, not merely S905X4.
5. A boot test that does not overwrite internal Android storage, where the upstream project supports it.
6. A documented rollback procedure that works with the user's available equipment (P30 Pro + iPhone; no PC).
7. A verified Android-based image-writing method from the P30, including OTG support, media capacity, image checksum and ability to re-read the written card/drive. The user has no PC, so do not assume normal desktop image-writer instructions are available.

