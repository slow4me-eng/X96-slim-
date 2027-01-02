# X96 Overdrive firmware lab

## Project goal

Build a polished, stable, remote-first TV experience for the owner's X96 Max Plus Ultra, with a restrained professional dark interface. The initial target is a reversible Android TV software layer; a true full-ROM replacement is a later track and must not be confused with an installable launcher or app patch.

## Confirmed profile (from prior live inspection / owner report)

- Retail model: X96 Max Plus Ultra
- SoC/platform: Amlogic S905X4 / Meson SC2
- GPU: ARM Mali-G31 MP2
- Installed firmware: slimBOXtv ATV 11.20 / Android 11
- ABI: arm64-v8a
- RAM: approximately 4 GB reported by Android
- Internal storage: approximately 64 GB class; exact eMMC capacity/geometry must be read from the live partition map
- Magisk root and wireless ADB were previously verified
- ADB target previously observed: 192.168.1.5:5555
- Operator has Huawei P30 Pro and iPhone 12, but no PC
- Exact PCB revision, Wi-Fi/BT module, Ethernet PHY, RAM/eMMC part numbers, bootloader build, DTB compatibility list, and partition layout are not yet confirmed

Do not infer board revision or peripherals from the retail model or SoC alone. X96 boxes can have board/peripheral variants.

## Important official-source findings

The official slimBOXtv X96 Max Plus Ultra page lists slimBOXtv 11.52 (page date 2025-05-01), S905X4, Mali-G31 MP2, and says it is based on X96Max_Plus_Ultra_20240531-2011. The page shows patch version ==.==.= (no specific patch version) and documents firmware installation through Amlogic USB Burning Tool. Treat 11.52 as a device-specific reference firmware, not proof that any arbitrary ZIP can upgrade 11.20.

Official page: https://slimboxtv.ru/x96max-plus-ultra/

The slimBOXtv patch mechanism is separate from full firmware flashing. Its add-on patch pages instruct copying the unextracted ZIP into /Internal shared storage/UpdateSBXtv, then selecting Settings -> Project slimBOXtv -> Installing a patch. The Cinema package page lists APKs and StartUpdateSBX; it is an optional application bundle, not a full ROM.

Official Cinema package: https://slimboxtv.ru/paket-kinomana/

The user has also downloaded SBX_ROM_14_64_bit.zip and an archive named Update_SBX_14_34_64bit_3.zip. These are not verified as compatible with this Android 11.20 X96. Do not install either on this device.

## Design direction: Overdrive TV

Target a 10-foot TV UI, landscape 1920x1080 baseline, controllable entirely by D-pad/OK/Back/Menu.

Visual language:
- Near-black charcoal background, neutral graphite surfaces, restrained electric-blue/cyan accent and one warm highlight only where status needs attention
- Crisp typography, strong hierarchy, generous spacing, no neon gradients, no decorative clutter, no fake metrics or AI-generated filler art
- Large focus states visible from sofa distance; no hover-only controls
- Predictable row/column navigation, visible focus restoration, safe Back behavior
- Quick launch row, user-installed media apps, HDMI/network/device status, settings and diagnostics
- Respect 4 GB RAM: avoid heavy background blur, video wallpaper, auto-playing previews and unnecessary animations
- Reduce startup work; no unnecessary always-running daemons
- Keep the stock system settings accessible as a recovery path

No streaming APKs or copyrighted app bundles will be redistributed. The shell can provide shortcuts and app integration, but users install apps from their own trusted sources.

## Engineering tracks

### Track A — reversible Overdrive Home (preferred first release)

1. Capture exact hardware/firmware/partition metadata using the read-only collection script.
2. Build a remote-friendly Android TV launcher APK (Android 11 / API 30 compatible).
3. Test it as a normal user-installed APK first. Do not replace the default Home activity until launch, D-pad focus, Back behavior, orientation, cold start and app-return tests pass.
4. Save the original Home activity and retain an explicit restore path.
5. Package an optional slimBOXtv patch only after inspecting a legitimate example patch and validating the exact StartUpdateSBX contract. Do not invent its installer semantics.
6. Deliver a signed/checksummed install package and a separate removal/rollback package.

This creates a custom TV environment without rewriting the kernel, vendor partition, bootloader or partition table. It is not a full custom ROM.

### Track B — matched Android firmware image

1. Obtain the exact official X96 Max Plus Ultra 11.52 ATV/AOSP image and its checksum from the official model page.
2. Identify the exact board revision and hardware peripherals from live read-only diagnostics and, if required, the PCB silkscreen.
3. Inspect the complete image structure: Amlogic burn package version, partition table, bootloader stage, DTB, kernel, vendor, super/dynamic partitions, vbmeta and recovery.
4. Establish which components can be modified legally and technically. Keep proprietary vendor blobs, bootloader, kernel, Widevine/DRM and device-specific firmware from the exact base image unless there is a verified reason to change them.
5. Build only reproducible, traceable changes on top of the exact device-matched base.
6. Test the image on external/recovery media if a supported non-destructive path exists.
7. Do not write to internal eMMC until a tested rollback route exists with the equipment actually available.

A flashable OTA ZIP is not interchangeable with an Amlogic USB Burning Tool .img. A folder of files or an arbitrary ZIP placed in internal storage does not provide a universal full-flash mechanism.

### Track C — P30-only flashing research

Amlogic USB Burning Tool's standard vendor procedure is a host-PC workflow. A community ADNL implementation exists for Android 11+ Amlogic boxes and has been tested on a Tanix X4 (S905X4/SC2), not on this X96 Max Plus Ultra. The existing Termux flasher branch is read-only and has not been validated on the P30/X96 USB link. The user currently lacks a confirmed USB-C OTG host adapter and a verified cable path.

Research/reference: https://github.com/srkraut/Amlogic-Flash

Do not enable partition writes merely because the chip family matches. The exact board and package must be verified first. Do not claim a tested P30-only flash route until USB enumeration and read-only device probing succeed on the real hardware.

## Hard safety gates before any destructive flash

- Exact device-tree/model and compatible strings captured
- Exact build fingerprint, board platform, ABI and bootloader properties captured
- Named partition map and dynamic partition metadata captured
- Exact eMMC geometry and free-space/partition sizes established
- Wi-Fi/BT module and Ethernet PHY identified
- Matching official firmware archive and checksum verified
- Complete backup of required device-specific partitions and persistent calibration/keys where technically possible
- Recovery route demonstrated with the user's available P30/iPhone setup
- Firmware image integrity and per-partition hashes checked
- A reviewed flash manifest that explicitly lists every partition to be written
- User sees an exact partition list and approves the destructive operation

The desired clean install can erase user data after the recovery route and firmware package are verified. It must not casually erase bootloader, calibration, factory/NVRAM, MAC, DRM or other device-identity partitions.

## Quality gates

- No claim of bug-free; require repeatable tests and disclose known limitations
- Boot loop / recovery access tested
- HDMI 1080p and 4K mode tests, overscan and remote-control tests
- Ethernet, Wi-Fi 2.4/5 GHz and Bluetooth tests
- Suspend/resume, cold boot, app launch and playback soak tests
- Hardware decoder, audio passthrough and HDMI audio tests
- Thermal and memory-pressure tests
- OTA/patch rollback tested
- Installer refuses wrong model, wrong Android major/build family, wrong ABI, low free space, missing root, and incomplete/corrupt package
- Installer logs all actions and never writes to bootloader/DTB/partition table by default

## Immediate next action

Run firmware-lab/collect-device-map.sh from Termux on the P30 while wireless ADB to the X96 is connected and Magisk root is approved. Attach its report here. It is read-only and does not reboot, install, erase, format or write any partitions.
