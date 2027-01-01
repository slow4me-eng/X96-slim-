'use strict';
/*
 * X96 Slim local bridge
 * - Same-origin dashboard/API on the private LAN
 * - Read-only allowlisted commands only
 * - Pairing token stored outside the served project directory
 */
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const PORT = Number(process.env.PORT || 8765);
const ROOT = path.resolve(__dirname, '..');
const INDEX_FILE = path.join(ROOT, 'index.html');
const TOKEN_FILE = path.join(os.homedir(), '.x96-slim-token');
const EXPERIMENT_STATE_FILE = path.join(os.homedir(), '.x96-overdrive-experiments.json');
const HOME_EXPERIMENT_STATE_FILE = path.join(os.homedir(), '.x96-overdrive-home-experiment.json');
const PROJECTIVY_PACKAGE = 'com.spocky.projengmenu';
const ANIMATION_SCALE_KEYS = ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'];
let experimentBusy = false;
const ADB_TARGET = String(process.env.X96_ADB_TARGET || '').trim();
if (ADB_TARGET) {
  const match = ADB_TARGET.match(/^((?:\d{1,3}\.){3}\d{1,3}):(\d{1,5})$/);
  const port = match ? Number(match[2]) : 0;
  if (!match || !isPrivateIPv4(match[1]) || port < 1 || port > 65535) {
    throw new Error('X96_ADB_TARGET must be a private IPv4 address and TCP port, e.g. 192.168.1.5:5555');
  }
}

function loadToken() {
  let value = String(process.env.X96_TOKEN || '').trim();
  if (value) {
    if (value.length < 32) throw new Error('X96_TOKEN must be at least 32 characters.');
    return value;
  }
  try { value = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (_) { value = ''; }
  if (!value) {
    value = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(TOKEN_FILE, value + '\n', { mode: 0o600, flag: 'wx' });
    console.log('A new pairing token was saved outside the web directory.');
    console.log('PAIRING TOKEN (private; enter it on your iPhone): ' + value);
  }
  try { fs.chmodSync(TOKEN_FILE, 0o600); } catch (_) {}
  return value;
}
const TOKEN = loadToken();


function readExperimentState() {
  try {
    const state = JSON.parse(fs.readFileSync(EXPERIMENT_STATE_FILE, 'utf8'));
    if (!state || state.id !== 'animations-half' || !state.original ||
        !ANIMATION_SCALE_KEYS.every(key => Object.prototype.hasOwnProperty.call(state.original, key))) return null;
    return state;
  } catch (_) {
    return null;
  }
}
function saveExperimentState(state) {
  fs.writeFileSync(EXPERIMENT_STATE_FILE, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  try { fs.chmodSync(EXPERIMENT_STATE_FILE, 0o600); } catch (_) {}
}
function removeExperimentState() {
  try { fs.unlinkSync(EXPERIMENT_STATE_FILE); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
async function readAnimationScales() {
  const values = {};
  const errors = [];
  for (const key of ANIMATION_SCALE_KEYS) {
    const result = await rootCommand('settings get global ' + key, 7000);
    if (!result.ok) {
      errors.push(key + ': ' + result.error);
      continue;
    }
    const raw = result.output.trim();
    if (!raw || raw.toLowerCase() === 'null') {
      values[key] = null;
    } else {
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || value > 10) errors.push(key + ': unexpected value');
      else values[key] = value;
    }
  }
  return { ok: errors.length === 0, values, errors };
}
async function writeAnimationScales(values) {
  const errors = [];
  for (const key of ANIMATION_SCALE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(values, key)) {
      errors.push(key + ': missing saved value');
      continue;
    }
    const value = values[key];
    let command;
    if (value === null) {
      command = 'settings delete global ' + key;
    } else if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10) {
      command = 'settings put global ' + key + ' ' + String(value);
    } else {
      errors.push(key + ': invalid scale value');
      continue;
    }
    const result = await rootCommand(command, 7000);
    if (!result.ok) errors.push(key + ': ' + result.error);
  }
  return { ok: errors.length === 0, errors, current: await readAnimationScales() };
}

function readHomeExperimentState() {
  try {
    const state = JSON.parse(fs.readFileSync(HOME_EXPERIMENT_STATE_FILE, 'utf8'));
    if (!state || state.id !== 'projectivy-home' ||
        typeof state.originalHome !== 'string' ||
        !/^[A-Za-z0-9._]+\/[A-Za-z0-9._$]+$/.test(state.originalHome) ||
        typeof state.targetHome !== 'string' ||
        !state.targetHome.startsWith(PROJECTIVY_PACKAGE + '/') ||
        !/^[A-Za-z0-9._]+\/[A-Za-z0-9._$]+$/.test(state.targetHome) ||
        state.originalHome === state.targetHome) return null;
    return state;
  } catch (_) {
    return null;
  }
}
function saveHomeExperimentState(state) {
  fs.writeFileSync(HOME_EXPERIMENT_STATE_FILE, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  try { fs.chmodSync(HOME_EXPERIMENT_STATE_FILE, 0o600); } catch (_) {}
}
function removeHomeExperimentState() {
  try { fs.unlinkSync(HOME_EXPERIMENT_STATE_FILE); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
function parseActivityComponent(output) {
  const lines = String(output || '').split('\n').map(line => line.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const match = lines[i].match(/^([A-Za-z0-9._]+\/[A-Za-z0-9._$]+)$/);
    if (match) return match[1];
  }
  return '';
}
async function getHomeActivity() {
  const result = await rootCommand('cmd package get-home-activity 2>&1', 8000);
  const component = parseActivityComponent(result.output);
  if (!result.ok || !component) {
    return { ok: false, component: '', error: result.error || result.output || 'Current Home activity could not be identified.' };
  }
  return { ok: true, component, error: '' };
}
async function getProjectivyHomeActivity() {
  const installed = await rootCommand('pm path ' + PROJECTIVY_PACKAGE, 8000);
  if (!installed.ok || !installed.output.includes('package:')) {
    return { installed: false, component: '', error: installed.error || 'Projectivy is not installed or is disabled.' };
  }
  const resolved = await rootCommand(
    'cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME -p ' + PROJECTIVY_PACKAGE + ' 2>&1',
    8000
  );
  const component = parseActivityComponent(resolved.output);
  if (!resolved.ok || !component || !component.startsWith(PROJECTIVY_PACKAGE + '/')) {
    return { installed: true, component: '', error: resolved.error || resolved.output || 'Projectivy Home activity could not be resolved.' };
  }
  return { installed: true, component, error: '' };
}
async function getHomeExperimentStatus() {
  const current = await getHomeActivity();
  const projectivy = await getProjectivyHomeActivity();
  const saved = readHomeExperimentState();
  return {
    currentHome: current.component,
    currentHomeOk: current.ok,
    projectivyInstalled: projectivy.installed,
    projectivyHome: projectivy.component,
    projectivyReady: Boolean(projectivy.component),
    activeExperiment: saved ? {
      id: saved.id,
      appliedAt: saved.appliedAt,
      originalHome: saved.originalHome,
      targetHome: saved.targetHome
    } : null,
    rollbackAvailable: Boolean(saved),
    errors: [current.error, projectivy.error].filter(Boolean)
  };
}
async function applyProjectivyHomeExperiment() {
  if (experimentBusy) return { ok: false, status: 409, error: 'Another experiment is already running.' };
  if (readHomeExperimentState()) return { ok: false, status: 409, error: 'A launcher experiment is already active. Restore the original Home activity first.' };
  experimentBusy = true;
  try {
    const current = await getHomeActivity();
    if (!current.ok) return { ok: false, status: 500, error: 'Could not identify the current Home activity: ' + current.error };
    const projectivy = await getProjectivyHomeActivity();
    if (!projectivy.component) return { ok: false, status: 409, error: 'Projectivy is not ready to become Home: ' + projectivy.error };
    if (current.component === projectivy.component) return { ok: false, status: 409, error: 'Projectivy is already the active Home activity.' };
    const state = {
      id: 'projectivy-home',
      appliedAt: new Date().toISOString(),
      originalHome: current.component,
      targetHome: projectivy.component
    };
    saveHomeExperimentState(state);
    const changed = await rootCommand('cmd package set-home-activity ' + state.targetHome, 10000);
    const verified = await getHomeActivity();
    if (!changed.ok || !verified.ok || verified.component !== state.targetHome) {
      const rollback = await rootCommand('cmd package set-home-activity ' + state.originalHome, 10000);
      const rollbackVerified = await getHomeActivity();
      const restored = rollback.ok && rollbackVerified.ok && rollbackVerified.component === state.originalHome;
      if (restored) removeHomeExperimentState();
      return {
        ok: false,
        status: 500,
        error: restored
          ? 'Projectivy could not be verified as Home; the original launcher was restored.'
          : 'Projectivy could not be verified and automatic rollback was incomplete. Use Restore original Home; saved rollback data was retained.',
        rollbackAvailable: !restored,
        details: [changed.error, verified.error, rollback.error, rollbackVerified.error].filter(Boolean)
      };
    }
    return { ok: true, experiment: state.id, before: state.originalHome, after: verified.component, rollbackAvailable: true };
  } catch (error) {
    return { ok: false, status: 500, error: error.message || String(error) };
  } finally {
    experimentBusy = false;
  }
}
async function restoreProjectivyHomeExperiment() {
  if (experimentBusy) return { ok: false, status: 409, error: 'Another experiment is already running.' };
  const state = readHomeExperimentState();
  if (!state) return { ok: false, status: 409, error: 'No saved original Home activity is available.' };
  experimentBusy = true;
  try {
    const restored = await rootCommand('cmd package set-home-activity ' + state.originalHome, 10000);
    const verified = await getHomeActivity();
    if (!restored.ok || !verified.ok || verified.component !== state.originalHome) {
      return {
        ok: false,
        status: 500,
        error: 'Original Home could not be verified. The saved rollback data remains available.',
        details: [restored.error, verified.error].filter(Boolean)
      };
    }
    removeHomeExperimentState();
    return { ok: true, experiment: state.id, restored: verified.component, rollbackAvailable: false };
  } catch (error) {
    return { ok: false, status: 500, error: error.message || String(error) };
  } finally {
    experimentBusy = false;
  }
}

async function getExperimentStatus() {
  const current = await readAnimationScales();
  const saved = readExperimentState();
  return {
    ok: current.ok,
    animationScales: current.values,
    errors: current.errors,
    activeExperiment: saved ? {
      id: saved.id,
      label: saved.label,
      appliedAt: saved.appliedAt,
      profileValue: saved.profileValue
    } : null,
    rollbackAvailable: Boolean(saved),
    homeExperiment: await getHomeExperimentStatus(),
    catalog: [{
      id: 'animations-half',
      label: 'Half-speed interface motion',
      reversible: true,
      risk: 'low',
      changes: ANIMATION_SCALE_KEYS
    }]
  };
}
async function applyAnimationExperiment() {
  if (experimentBusy) return { ok: false, status: 409, error: 'Another experiment is already running.' };
  if (readExperimentState()) return { ok: false, status: 409, error: 'An animation experiment is already active. Restore it before applying another.' };
  experimentBusy = true;
  try {
    const before = await readAnimationScales();
    if (!before.ok) return { ok: false, status: 500, error: 'Could not read all original animation settings: ' + before.errors.join('; ') };
    const state = {
      id: 'animations-half',
      label: 'Half-speed interface motion',
      appliedAt: new Date().toISOString(),
      profileValue: 0.5,
      original: before.values
    };
    saveExperimentState(state);
    const changed = await writeAnimationScales({
      window_animation_scale: 0.5,
      transition_animation_scale: 0.5,
      animator_duration_scale: 0.5
    });
    if (!changed.ok || !changed.current.ok ||
        !ANIMATION_SCALE_KEYS.every(key => changed.current.values[key] === 0.5)) {
      const rollback = await writeAnimationScales(state.original);
      if (rollback.ok) removeExperimentState();
      return { ok: false, status: 500, error: rollback.ok
        ? 'The experiment could not be verified; original settings were restored.'
        : 'The experiment could not be verified and rollback was incomplete. The saved rollback file was retained; retry Restore original values.',
        rollbackAvailable: !rollback.ok,
        details: changed.errors.concat(changed.current.errors, rollback.errors) };
    }
    return { ok: true, experiment: state.id, before: state.original, after: changed.current.values, rollbackAvailable: true };
  } catch (error) {
    return { ok: false, status: 500, error: error.message || String(error) };
  } finally {
    experimentBusy = false;
  }
}
async function restoreAnimationExperiment() {
  if (experimentBusy) return { ok: false, status: 409, error: 'Another experiment is already running.' };
  const state = readExperimentState();
  if (!state) return { ok: false, status: 409, error: 'There is no saved animation experiment to restore.' };
  experimentBusy = true;
  try {
    const restored = await writeAnimationScales(state.original);
    if (!restored.ok) {
      return { ok: false, status: 500, error: 'Restore was incomplete. The saved rollback values were kept for another attempt.', details: restored.errors };
    }
    removeExperimentState();
    return { ok: true, experiment: state.id, restored: restored.current.values, rollbackAvailable: false };
  } catch (error) {
    return { ok: false, status: 500, error: error.message || String(error) };
  } finally {
    experimentBusy = false;
  }
}

function isPrivateIPv4(address) {
  const parts = String(address).split('.').map(Number);
  if (parts.length !== 4 || parts.some(value => !Number.isInteger(value) || value < 0 || value > 255)) return false;
  return parts[0] === 10 ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168) ||
    (parts[0] === 169 && parts[1] === 254);
}
function getLanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(item => item && !item.internal && item.family === 'IPv4' && isPrivateIPv4(item.address))
    .map(item => item.address.toLowerCase());
}
const localAddresses = getLanAddresses();
const allowedHosts = new Set(['localhost', '127.0.0.1', ...localAddresses]);
function requestHost(req) {
  const value = String(req.headers.host || '').trim().toLowerCase();
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    return end > 0 ? value.slice(1, end) : '';
  }
  return value.split(':')[0];
}
function isTrustedRequestHost(req) {
  return allowedHosts.has(requestHost(req));
}
function isTrustedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' &&
      parsed.host.toLowerCase() === String(req.headers.host || '').toLowerCase();
  } catch (_) {
    return false;
  }
}

function securityHeaders(contentType) {
  return {
    'Content-Type': contentType || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"
  };
}
function sendJson(res, status, data) {
  res.writeHead(status, securityHeaders());
  res.end(JSON.stringify(data));
}
function isAuthorized(req) {
  const supplied = Buffer.from(String(req.headers['x-x96-token'] || ''), 'utf8');
  const expected = Buffer.from(TOKEN, 'utf8');
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}
function shellQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}
function rootCommand(command, timeoutMs) {
  const run = () => new Promise(resolve => {
    const executable = ADB_TARGET ? 'adb' : 'su';
    const args = ADB_TARGET
      ? ['-s', ADB_TARGET, 'shell', 'su -c ' + shellQuote(command)]
      : ['-c', command];
    execFile(executable, args, {
      timeout: timeoutMs || 7000,
      maxBuffer: 1024 * 1024,
      windowsHide: true
    }, (error, stdout, stderr) => resolve({
      ok: !error,
      output: String(stdout || '').trim(),
      error: error ? String(stderr || error.message || 'Command failed').trim() : ''
    }));
  });

  return (async () => {
    let result = await run();
    if (ADB_TARGET && !result.ok && /offline|no devices|device.*not found|transport|connection|closed|unable to connect/i.test(result.error)) {
      try {
        await execFilePromise('adb', ['connect', ADB_TARGET], 8000);
        result = await run();
      } catch (_) {
        // Preserve the original diagnostic failure if reconnect also fails.
      }
    }
    return result;
  })();
}
function execFilePromise(executable, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(executable, args, {
      timeout: timeoutMs || 10000,
      maxBuffer: 256 * 1024,
      windowsHide: true
    }, (error, stdout, stderr) => {
      if (error) return reject(new Error(String(stderr || error.message || 'Command failed').trim()));
      resolve(String(stdout || '').trim());
    });
  });
}
async function ensureAdbConnection() {
  if (!ADB_TARGET) return;
  await execFilePromise('adb', ['connect', ADB_TARGET], 12000);
  let lastState = 'waiting for authorization';
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const state = await execFilePromise('adb', ['-s', ADB_TARGET, 'get-state'], 8000);
      if (state === 'device') {
        console.log('ADB connected to X96 at ' + ADB_TARGET + '.');
        return;
      }
      lastState = state || 'no state returned';
    } catch (error) {
      lastState = error.message;
    }
    if (attempt === 0) console.log('Waiting for the X96 ADB authorization prompt. Approve this P30 on the TV if prompted.');
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('ADB did not become ready after 40 seconds: ' + lastState);
}
async function getProperties() {
  const keys = [
    'ro.product.model',
    'ro.build.version.release',
    'ro.build.display.id',
    'ro.board.platform',
    'ro.product.cpu.abi',
    'ro.hardware',
    'ro.product.device',
    'ro.product.board',
    'ro.build.fingerprint',
    'ro.boot.hardware',
    'ro.bootloader'
  ];
  const entries = [];
  for (const key of keys) entries.push([key, await rootCommand('getprop ' + key)]);
  const rootIdentity = await rootCommand('id -u');
  const device = {};
  const errors = [];
  for (const [key, result] of entries) {
    device[key] = result.output;
    if (!result.ok) errors.push(result.error);
  }
  if (!rootIdentity.ok) errors.push(rootIdentity.error);
  return {
    device,
    rootCommandOk: errors.length === 0,
    rootVerified: rootIdentity.ok && rootIdentity.output.trim() === '0',
    rootIdentity: rootIdentity.output,
    errors
  };
}
function numberFrom(text, pattern) {
  const match = String(text || '').match(pattern);
  return match ? Number(match[1]) : null;
}
async function getDiagnostics() {
  const commands = [];
  for (const [command, timeout] of [
    ['cat /proc/meminfo', 7000],
    ['df -k /data', 7000],
    ['cat /proc/uptime', 7000],
    ['cat /proc/cpuinfo', 7000],
    ['for f in /sys/class/thermal/thermal_zone*/temp; do if [ -r "$f" ]; then printf "%s=" "$f"; cat "$f"; fi; done', 7000],
    ['dumpsys cpuinfo | head -n 20', 10000]
  ]) commands.push(await rootCommand(command, timeout));
  const [mem, disk, uptime, cpu, thermal, cpuProcesses] = commands;
  const totalKb = numberFrom(mem.output, /^MemTotal:\s+(\d+)/m);
  const freeKb = numberFrom(mem.output, /^MemFree:\s+(\d+)/m);
  const availableKb = numberFrom(mem.output, /^MemAvailable:\s+(\d+)/m);
  const diskLine = disk.output.split('\n').filter(Boolean).slice(-1)[0] || '';
  const diskParts = diskLine.trim().split(/\s+/);
  const uptimeSeconds = numberFrom(uptime.output, /^([\d.]+)/);
  const cpuHardware = (cpu.output.match(/^(?:Hardware|Model name|Processor)\s*:\s*(.+)$/mi) || [])[1] || '';
  const temperatures = thermal.output.split('\n').filter(Boolean).map(line => {
    const parts = line.split('=');
    const raw = Number(parts[1]);
    return {
      sensor: path.basename(path.dirname(parts[0] || 'thermal')),
      celsius: Number.isFinite(raw) ? Math.round((raw > 1000 ? raw / 1000 : raw) * 10) / 10 : null
    };
  });
  return {
    memory: { totalKb, freeKb, availableKb, raw: mem.output },
    storage: {
      filesystem: diskParts[0] || '',
      totalKb: diskParts[1] ? Number(diskParts[1]) : null,
      usedKb: diskParts[2] ? Number(diskParts[2]) : null,
      availableKb: diskParts[3] ? Number(diskParts[3]) : null,
      usedPercent: diskParts[4] || '',
      mount: diskParts[5] || '/data',
      raw: disk.output
    },
    uptimeSeconds,
    cpuHardware,
    cpuProcesses: cpuProcesses.output,
    temperatures,
    commandStatus: commands.map(result => result.ok),
    errors: commands.filter(result => !result.ok).map(result => result.error)
  };
}
async function getApps() {
  const result = await rootCommand('pm list packages', 10000);
  const disabledResult = await rootCommand('pm list packages -d', 10000);
  const packages = result.output.split('\n')
    .map(line => line.replace(/^package:/, '').trim())
    .filter(Boolean)
    .sort();
  const disabledPackages = disabledResult.output.split('\n')
    .map(line => line.replace(/^package:/, '').trim())
    .filter(Boolean)
    .sort();
  const disabledSet = new Set(disabledPackages);
  const tracked = [
    { id: 'youtube', label: 'YouTube for Android TV', packageName: 'com.google.android.youtube.tv', purpose: 'Long-form playback' },
    { id: 'projectivy', label: 'Projectivy Launcher', packageName: 'com.spocky.projengmenu', purpose: 'Home screen' },
    { id: 'kodi', label: 'Kodi', packageName: 'org.xbmc.kodi', purpose: 'Media library' },
    { id: 'chrome', label: 'Chrome', packageName: 'com.android.chrome', purpose: 'Browser playback fallback' },
    { id: 'smarttube', label: 'SmartTube Stable (current ID)', packageName: 'org.smarttube.stable', purpose: 'Alternative YouTube client' },
    { id: 'smarttube-beta', label: 'SmartTube Beta (current ID)', packageName: 'org.smarttube.beta', purpose: 'Alternative YouTube client' },
    { id: 'smarttube-fdroid', label: 'SmartTube F-Droid (current ID)', packageName: 'org.smarttube.fdroid', purpose: 'Alternative YouTube client' },
    { label: 'Legacy SmartTube package - verify source', packageName: 'com.teamsmart.videomanager.tv', purpose: 'Old application ID; inspect only', legacy: true }
  ].map(item => Object.assign({}, item, {
    installed: packages.includes(item.packageName),
    disabled: disabledSet.has(item.packageName),
    launchable: Boolean(item.id) && packages.includes(item.packageName) && !disabledSet.has(item.packageName)
  }));
  return {
    ok: result.ok && disabledResult.ok,
    count: packages.length,
    disabledCount: disabledPackages.length,
    packages,
    disabledPackages,
    tracked,
    error: [result.error, disabledResult.error].filter(Boolean).join('; ')
  };
}

async function getPerformanceSample() {
  const command = [
    'a="$(awk \'/^cpu / { t=0; for (i=2; i<=NF; i++) t+=$i; idle=$5+$6; print t, idle }\' /proc/stat)"',
    'sleep 1',
    'b="$(awk \'/^cpu / { t=0; for (i=2; i<=NF; i++) t+=$i; idle=$5+$6; print t, idle }\' /proc/stat)"',
    'set -- $a; ta=$1; ia=$2; set -- $b; tb=$1; ib=$2',
    'awk -v ta="$ta" -v ia="$ia" -v tb="$tb" -v ib="$ib" \'BEGIN { dt=tb-ta; di=ib-ia; if (dt>0) printf "CPU_BUSY_PERCENT=%.1f\\n", 100*(dt-di)/dt; else print "CPU_BUSY_PERCENT=unavailable" }\'',
    'printf "LOAD_AVERAGE="; cat /proc/loadavg',
    'printf "\\nTOP_PROCESSES\\n"; dumpsys cpuinfo | head -n 12'
  ].join('; ');
  const result = await rootCommand(command, 8000);
  const output = result.output || '';
  const cpu = (output.match(/CPU_BUSY_PERCENT=([0-9.]+)/) || [])[1];
  const load = (output.split('\n').find(line => line.startsWith('LOAD_AVERAGE=')) || '').replace('LOAD_AVERAGE=', '');
  const processes = (output.split('TOP_PROCESSES\n')[1] || '').trim();
  return {
    ok: result.ok,
    capturedAt: new Date().toISOString(),
    cpuBusyPercent: cpu == null ? null : Number(cpu),
    loadAverage: load,
    topProcesses: processes,
    error: result.error
  };
}

async function getPlaybackChecks() {
  const commands = [];
  for (const [command, timeout] of [
    ['dumpsys package com.google.android.youtube.tv | grep -m1 "versionName=" || true', 10000],
    ['dumpsys package com.google.android.gms | grep -m1 "versionName=" || true', 10000],
    ['cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME 2>&1', 10000],
    ['for f in /vendor/etc/media_codecs.xml /vendor/etc/media_codecs_c2.xml /system/etc/media_codecs.xml /system/vendor/etc/media_codecs.xml /odm/etc/media_codecs.xml; do if [ -r "$f" ]; then echo "FILE=$f"; grep -Eo \'name="[^"]+"\' "$f" | head -n 100; fi; done', 12000],
    ['dumpsys package org.smarttube.stable | grep -m1 "versionName=" || true', 10000],
    ['dumpsys package org.smarttube.beta | grep -m1 "versionName=" || true', 10000],
    ['dumpsys package org.smarttube.fdroid | grep -m1 "versionName=" || true', 10000],
    ['dumpsys package com.teamsmart.videomanager.tv | grep -m1 "versionName=" || true', 10000],
    ['dumpsys package com.spocky.projengmenu | grep -m1 "versionName=" || true', 10000],
    ['dumpsys package org.xbmc.kodi | grep -m1 "versionName=" || true', 10000],
    ['dumpsys package com.android.chrome | grep -m1 "versionName=" || true', 10000]
  ]) commands.push(await rootCommand(command, timeout));
  const codecLines = commands[3].output.split('\n').filter(Boolean);
  const decoderDeclared = expression => codecLines.some(line => /decoder/i.test(line) && expression.test(line));
  return {
    youtubeTvVersion: commands[0].output,
    googlePlayServicesVersion: commands[1].output,
    defaultHomeActivity: commands[2].output,
    codecInventory: commands[3].output,
    advertisedDecoders: {
      av1: decoderDeclared(/av1/i),
      vp9: decoderDeclared(/vp9/i),
      h264: decoderDeclared(/avc|h[.]?264/i),
      hevc: decoderDeclared(/hevc|h[.]?265/i)
    },
    smartTubeStableVersion: commands[4].output,
    smartTubeBetaVersion: commands[5].output,
    smartTubeFdroidVersion: commands[6].output,
    legacySmartTubeVersion: commands[7].output,
    projectivyVersion: commands[8].output,
    kodiVersion: commands[9].output,
    chromeVersion: commands[10].output,
    commandStatus: commands.map(result => result.ok),
    errors: commands.filter(result => !result.ok).map(result => result.error)
  };
}

async function getNetworkDiagnostics() {
  const commands = [];
  for (const command of [
    'ip -4 -o addr show scope global 2>&1',
    'ip route show default 2>&1',
    "getprop | grep -E '^\\[net\\.dns[0-9]+\\]'",
    'settings get global private_dns_mode 2>&1',
    'settings get global private_dns_specifier 2>&1',
    'ping -c 1 -W 2 youtubei.googleapis.com 2>&1 || true',
    'ping -c 1 -W 2 googlevideo.com 2>&1 || true'
  ]) commands.push(await rootCommand(command, 6000));
  return {
    addresses: commands[0].output,
    defaultRoute: commands[1].output,
    dnsProperties: commands[2].output,
    privateDnsMode: commands[3].output,
    privateDnsSpecifier: commands[4].output,
    youtubeApiProbe: commands[5].output,
    videoCdnProbe: commands[6].output,
    commandStatus: commands.map(result => result.ok),
    errors: commands.filter(result => !result.ok).map(result => result.error)
  };
}

async function getPlaybackLog() {
  const result = await rootCommand(
    "logcat -d -t 800 -v time | grep -Ei 'MediaCodec|CCodec|OMX|ExoPlayer|YouTube|ytplayer|Widevine|Drm|Codec2|ACodec|Cronet|OkHttp|UnknownHost|SSL|HttpDataSource|ConnectException|SocketTimeout|org[.]smarttube|com[.]teamsmart' | tail -n 100",
    15000
  );
  const safeOutput = result.output
    .replace(/https?:\/\/\S+/gi, '[URL REDACTED]')
    .replace(/([?&]v=)[A-Za-z0-9_-]{6,}/gi, '$1[ID REDACTED]');
  return { ok: result.ok, lines: safeOutput ? safeOutput.split('\n').length : 0, output: safeOutput, error: result.error };
}

async function getFirmwarePreflight() {
  const properties = await getProperties();
  const deviceTreeModel = await rootCommand('cat /proc/device-tree/model 2>/dev/null || true');
  const partitionMap = await rootCommand('ls -l /dev/block/by-name 2>&1 || true');
  return {
    device: properties.device,
    rootCommandOk: properties.rootCommandOk,
    deviceTreeModel: deviceTreeModel.output.replace(/\0/g, '').trim(),
    partitionMap: partitionMap.output,
    errors: properties.errors.concat([deviceTreeModel, partitionMap].filter(x => !x.ok).map(x => x.error))
  };
}


const server = http.createServer(async (req, res) => {
  if (!isTrustedRequestHost(req)) return sendJson(res, 403, { error: 'Untrusted Host header' });
  if (!isTrustedOrigin(req)) return sendJson(res, 403, { error: 'Cross-origin request rejected' });

  let url;
  try { url = new URL(req.url, 'http://127.0.0.1'); }
  catch (_) { return sendJson(res, 400, { error: 'Bad request URL' }); }

  // Serve only the dashboard entry point; never expose bridge source or token files.
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    return fs.readFile(INDEX_FILE, (error, content) => {
      if (error) return sendJson(res, 500, { error: 'Dashboard file is unavailable' });
      res.writeHead(200, securityHeaders('text/html; charset=utf-8'));
      res.end(content);
    });
  }
  if (req.method === 'GET' && url.pathname === '/health') {
    return sendJson(res, 200, { ok: true, name: 'X96 Slim local bridge', version: 4 });
  }
  const allowed = ['/api/overview', '/api/diagnostics', '/api/apps', '/api/playback', '/api/playback-log', '/api/network', '/api/firmware-preflight', '/api/experiments', '/api/performance-sample'];
  const remoteKeys = {
    up: 19, down: 20, left: 21, right: 22,
    ok: 23, enter: 66, back: 4, home: 3,
    menu: 82, playpause: 85, volumeup: 24,
    volumedown: 25, mute: 164
  };
  const remoteMatch = url.pathname.match(/^\/api\/remote\/([a-z]+)$/);
  const remoteId = remoteMatch ? remoteMatch[1] : '';
  const isRemoteRoute = Boolean(remoteId && Object.prototype.hasOwnProperty.call(remoteKeys, remoteId));

  const launchPackages = {
    youtube: 'com.google.android.youtube.tv',
    projectivy: 'com.spocky.projengmenu',
    kodi: 'org.xbmc.kodi',
    chrome: 'com.android.chrome',
    smarttube: 'org.smarttube.stable',
    'smarttube-beta': 'org.smarttube.beta',
    'smarttube-fdroid': 'org.smarttube.fdroid'
  };
  const launchMatch = url.pathname.match(/^\/api\/launch\/([a-z-]+)$/);
  const launchId = launchMatch ? launchMatch[1] : '';
  const isLaunchRoute = Boolean(launchId && Object.prototype.hasOwnProperty.call(launchPackages, launchId));
  const experimentMatch = url.pathname.match(/^\/api\/experiments\/(animations-half|animations-restore|projectivy-home|home-restore)$/);
  const experimentId = experimentMatch ? experimentMatch[1] : '';
  const isExperimentRoute = Boolean(experimentId);

  if (allowed.includes(url.pathname) && req.method !== 'GET') {
    res.writeHead(405, Object.assign(securityHeaders(), { Allow: 'GET' }));
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }
  if ((isLaunchRoute || isRemoteRoute || isExperimentRoute) && req.method !== 'POST') {
    res.writeHead(405, Object.assign(securityHeaders(), { Allow: 'POST' }));
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }
  if ((isLaunchRoute || isRemoteRoute || isExperimentRoute) && (Number(req.headers['content-length'] || 0) > 0 || req.headers['transfer-encoding'])) {
    res.writeHead(413, Object.assign(securityHeaders(), { Connection: 'close' }));
    return res.end(JSON.stringify({ error: 'Request body not accepted' }));
  }
  if (!allowed.includes(url.pathname) && !isLaunchRoute && !isRemoteRoute && !isExperimentRoute) return sendJson(res, 404, { error: 'Not found' });
  if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Pairing token missing or incorrect' });

  try {
    if (url.pathname === '/api/overview') {
      const result = await getProperties();
      return sendJson(res, 200, {
        ok: true, device: result.device,
        rootCommandOk: result.rootCommandOk,
        rootVerified: result.rootVerified,
        rootIdentity: result.rootIdentity,
        errors: result.errors
      });
    }
    if (url.pathname === '/api/diagnostics') {
      return sendJson(res, 200, { ok: true, diagnostics: await getDiagnostics() });
    }
    if (url.pathname === '/api/apps') {
      return sendJson(res, 200, { ok: true, apps: await getApps() });
    }
    if (url.pathname === '/api/playback') {
      return sendJson(res, 200, { ok: true, playback: await getPlaybackChecks() });
    }
    if (url.pathname === '/api/playback-log') {
      return sendJson(res, 200, { ok: true, playbackLog: await getPlaybackLog() });
    }
    if (url.pathname === '/api/network') {
      return sendJson(res, 200, { ok: true, network: await getNetworkDiagnostics() });
    }
    if (url.pathname === '/api/firmware-preflight') {
      return sendJson(res, 200, { ok: true, preflight: await getFirmwarePreflight() });
    }
    if (url.pathname === '/api/experiments') {
      return sendJson(res, 200, { ok: true, experiments: await getExperimentStatus() });
    }
    if (url.pathname === '/api/performance-sample') {
      return sendJson(res, 200, { ok: true, performance: await getPerformanceSample() });
    }
    if (isExperimentRoute) {
      const actions = {
        'animations-half': applyAnimationExperiment,
        'animations-restore': restoreAnimationExperiment,
        'projectivy-home': applyProjectivyHomeExperiment,
        'home-restore': restoreProjectivyHomeExperiment
      };
      const result = await actions[experimentId]();
      return sendJson(res, result.ok ? 200 : (result.status || 500), result);
    }
    if (isRemoteRoute) {
      const keyCode = remoteKeys[remoteId];
      const result = await rootCommand('input keyevent ' + keyCode, 7000);
      return sendJson(res, result.ok ? 200 : 500, {
        ok: result.ok,
        key: remoteId,
        keyCode,
        output: result.output,
        error: result.error
      });
    }
    if (isLaunchRoute) {
      const packageName = launchPackages[launchId];
      const launch = await rootCommand('monkey -p ' + packageName + ' 1', 12000);
      return sendJson(res, launch.ok ? 200 : 500, {
        ok: launch.ok,
        app: launchId,
        packageName,
        output: launch.output,
        error: launch.error
      });
    }
  } catch (error) {
    return sendJson(res, 500, { error: String(error.message || error) });
  }
});
server.on('clientError', (_error, socket) => {
  if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
});
async function startBridge() {
  try {
    await ensureAdbConnection();
  } catch (error) {
    console.error('Could not connect to the X96 over ADB: ' + error.message);
    console.error('Check that the X96 is online and the ADB target address/port is correct.');
    process.exitCode = 1;
    return;
  }
  server.listen(PORT, '0.0.0.0', () => {
    const addresses = localAddresses.filter(address => address.indexOf(':') === -1);
    console.log('X96 Slim bridge listening on port ' + PORT);
    console.log('Execution mode: ' + (ADB_TARGET ? 'P30 -> X96 over ADB (' + ADB_TARGET + ')' : 'local X96 root'));
    console.log('Open on the same Wi-Fi: http://<BRIDGE-HOST-LAN-IP>:' + PORT);
    console.log('Bridge-host LAN addresses: ' + (addresses.join(', ') || 'not detected'));
    console.log('Diagnostics are read-only; fixed app-launch and remote-key actions are enabled. No arbitrary shell or firmware actions are exposed.');
    if (ADB_TARGET) {
      rootCommand('id -u', 12000).then(result => {
        console.log(result.ok && result.output === '0'
          ? 'Remote Magisk root verified on the X96.'
          : 'Remote root not yet verified. Approve the Magisk request on the X96, then pair and refresh.');
      });
    }
  });
}
startBridge();
