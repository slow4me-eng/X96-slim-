mod adnl;
mod image;
mod job;
mod usb;

use anyhow::{Context, Result, bail};
use image::{AmlImage, human};
use job::{Event, FlashOptions, Level};
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::Duration;

fn sink() -> Box<job::Sink> {
    Box::new(|event| match event {
        Event::Log(level, message) => {
            let prefix = match level {
                Level::Info => "[*]",
                Level::Ok => "[OK]",
                Level::Warn => "[!]",
                Level::Error => "[ERROR]",
            };
            println!("{prefix} {message}");
        }
        Event::Progress { phase, done, total, .. } if total > 0 => {
            let pct = (done.saturating_mul(100) / total).min(100);
            eprint!("\r{phase}: {pct}%");
            if pct == 100 { eprintln!(); }
        }
        Event::Progress { phase, .. } => eprint!("\r{phase}"),
        Event::Identified(desc) => println!("[DEVICE] {desc}"),
        Event::PartCheck(name, ok) => println!("[{}] {name} checksum", if ok { "OK" } else { "FAIL" }),
        Event::CrcCheck(ok) => println!("[{}] Image CRC", if ok { "OK" } else { "FAIL" }),
        Event::Done(result) => println!("{result:?}"),
    })
}

fn usage() {
    println!("X96 S905X4 ADNL flasher (Android/Termux lab build)");
    println!("Commands:");
    println!("  info <image.img>                  inspect image, CRC and partition SHA-1");
    println!("  devices                           list USB devices visible to libusb");
    println!("  probe                             identify ADNL device; makes no changes");
    println!("  check <image.img>                 validate image and plan for super only");
    println!("  flash <image.img> --confirm X96MAXPLUSULTRA");
    println!("                                    write super only; CRC/SHA checks are mandatory");
}

fn parts_or_default(args: &[String]) -> Result<Vec<String>> {
    let parts: Vec<String> = args.iter()
        .filter_map(|s| s.strip_prefix("--part=").map(str::to_string))
        .collect();
    if args.iter().any(|s| s == "--part") {
        bail!("use --part=super (only super is enabled in this lab build)");
    }
    let parts = if parts.is_empty() { vec!["super".to_string()] } else { parts };
    if parts.len() != 1 || parts[0] != "super" {
        bail!("this lab build only permits writing the super partition");
    }
    Ok(parts)
}

fn inspect(path: &PathBuf) -> Result<()> {
    let img = AmlImage::open(path)?;
    println!("Image: {}", path.display());
    println!("Version: {} | Size: {} | Items: {}", img.version, human(img.file_size), img.items.len());
    println!("Header CRC: {}", if img.check_crc(|_, _| {})? { "OK" } else { "MISMATCH" });
    println!("{:<10} {:<24} {:>12} {:<8} {}", "TYPE", "NAME", "SIZE", "FORMAT", "SHA-1");
    for item in &img.items {
        if item.main_type == "VERIFY" { continue; }
        let sha = if item.is_partition() {
            match img.expected_sha1(&item.sub_type)? {
                Some(want) => {
                    let got = img.sha1_of(item, |_, _| {})?;
                    if got == want { "OK".to_string() } else { "MISMATCH".to_string() }
                }
                None => "MISSING".to_string(),
            }
        } else { String::new() };
        println!("{:<10} {:<24} {:>12} {:<8} {}", item.main_type, item.sub_type, human(item.size), item.format(), sha);
    }
    Ok(())
}

fn check(path: &PathBuf, parts: &[String]) -> Result<()> {
    let img = AmlImage::open(path)?;
    job::plan(&img, parts)?;
    let sink = sink();
    job::verify_image(&img, parts, &AtomicBool::new(false), &*sink)?;
    println!("[OK] Pre-flight passed. No USB writes were performed.");
    Ok(())
}

fn run() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("info") if args.len() == 2 => inspect(&PathBuf::from(&args[1])),
        Some("devices") => {
            println!("{}", usb::libusb_version());
            let devices = usb::scan(true);
            if devices.is_empty() { println!("No USB devices found."); }
            for device in devices { println!("{}", device.describe()); }
            Ok(())
        }
        Some("probe") if args.len() == 1 => {
            let sink = sink();
            job::run(
                Arc::new(AmlImage::empty()),
                FlashOptions {
                    partitions: vec![],
                    precheck: false,
                    reboot: false,
                    wait_for_device: Duration::from_secs(300),
                    probe_only: true,
                },
                Arc::new(AtomicBool::new(false)),
                &*sink,
            )
        }
        Some("check") if args.len() == 2 => {
            let parts = vec!["super".to_string()];
            check(&PathBuf::from(&args[1]), &parts)
        }
        Some("flash") if args.len() >= 4 => {
            let path = PathBuf::from(&args[1]);
            let confirm = args.windows(2).any(|w| w[0] == "--confirm" && w[1] == "X96MAXPLUSULTRA");
            if !confirm {
                bail!("flash blocked: add --confirm X96MAXPLUSULTRA only after the image and exact board revision have been checked");
            }
            let parts = parts_or_default(&args[2..])?;
            let img = Arc::new(AmlImage::open(&path).context("opening firmware image")?);
            let sink = sink();
            job::run(
                img,
                FlashOptions {
                    partitions: parts,
                    precheck: true,
                    reboot: true,
                    wait_for_device: Duration::from_secs(600),
                    probe_only: false,
                },
                Arc::new(AtomicBool::new(false)),
                &*sink,
            )
        }
        _ => {
            usage();
            bail!("invalid command or arguments");
        }
    }
}

fn main() {
    if let Err(error) = run() {
        eprintln!("ERROR: {error:#}");
        std::process::exit(1);
    }
}
