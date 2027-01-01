# X96 S905X4 ADNL Flasher — Termux experiment

This is a **native ARM64 Android/Termux port experiment** based on the MIT-licensed ADNL implementation in [srkraut/Amlogic-Flash](https://github.com/srkraut/Amlogic-Flash).

It is intended for a rooted ARM64 Android phone acting as USB host, with an Amlogic S905X4 box connected to its OTG port. The repository CI formats and tests the host build, then attempts a native Android ARM64 cross-build and publishes the binary as a workflow artifact. Its output is experimental until verified on the actual P30 Pro and X96 box.

## What it can do

- `info`: parse an Amlogic `.img`, list partitions and check CRC/SHA-1.
- `devices`: list USB devices visible to libusb.
- `probe`: identify an S905X4 ADNL device without writing.
- `check`: verify the image and selected partition before USB is touched.
- `flash`: currently restricted to the `super` partition. CRC and SHA-1 prechecks cannot be disabled. The box verifies the written partition before reboot.

The `flash` command requires the explicit text `--confirm X96MAXPLUSULTRA`. This is a guardrail, **not** proof that a firmware image is compatible.

## Important limits

- The upstream flasher was tested on a Tanix X4 (S905X4/SC2, Android 11), not on the X96 Max Plus Ultra. The same SoC/platform makes it a promising probe candidate, not a guarantee.
- This port has not yet been validated on the Huawei P30 Pro or the X96 box. Android USB host access, libusb device enumeration and interface claiming must pass the read-only `devices` and `probe` tests first.
- It does not erase the whole eMMC and refuses the protected `bootloader` and `_aml_dtb` partitions through the upstream safety checks.
- It must only be used with an image for the exact X96 Max Plus Ultra board revision. Do not flash an X96 X4, X96 Max Plus (S905X3), or generic S905X4 image just because the chipset name matches.

## Build on the Huawei (Termux)

Install Termux from a current supported source, open it, then run:

```bash
pkg update -y
pkg install -y git rust clang make pkg-config
git clone --branch termux-flasher-lab https://github.com/slow4me-eng/X96-slim-.git
cd X96-slim-/termux-flasher
./build.sh
```

Root is used only when probing the connected USB device, because Android normally restricts raw USB device access:

```bash
su -c "$HOME/X96-slim-/termux-flasher/target/release/x96-amlogic-flash devices"
su -c "$HOME/X96-slim-/termux-flasher/target/release/x96-amlogic-flash probe"
```

No flash command should be run until the image is inspected and the box is detected in ADNL U-Boot stage.

## Based on

- Upstream source: https://github.com/srkraut/Amlogic-Flash
- Upstream license: MIT (included as `LICENSE`).


Build workflow refresh: Android SDK bootstrap now uses the current setup action and only installs platform-tools, avoiding the retired SDK `tools` package.
