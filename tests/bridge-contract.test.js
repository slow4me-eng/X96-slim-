const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'bridge/server.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

assert.match(server, /path\.join\(os\.homedir\(\), '\.x96-slim-token'\)/, 'pairing token must live outside the web root');
assert.match(server, /crypto\.timingSafeEqual/, 'token checks should use constant-time comparison');
assert.match(server, /url\.pathname === '\/' \|\| url\.pathname === '\/index\.html'/, 'only the dashboard entry point should be served');
assert.match(server, /if \(!isAuthorized\(req\)\)/, 'API routes must require authentication');
assert.match(server, /function isTrustedRequestHost\(req\)/, 'Host header must be checked against local addresses');
assert.match(server, /function isTrustedOrigin\(req\)/, 'cross-origin browser requests must be rejected');
assert.match(server, /Untrusted Host header/, 'DNS-rebinding hostnames must not be trusted');
assert.match(server, /function isPrivateIPv4\(address\)/, 'only private IPv4 LAN addresses should be added to the allow-list');
assert.doesNotMatch(server, /endsWith\(['"]\.local['"]\)/, 'do not trust arbitrary local hostnames');
assert.match(server, /\/api\/firmware-preflight/, 'read-only firmware preflight endpoint should exist');
assert.match(server, /\/api\/playback/, 'read-only playback endpoint should exist');
assert.match(server, /\/api\/playback-log/, 'filtered playback log endpoint should exist');
assert.match(server, /logcat -d -t 800/, 'playback log must be limited to a recent bounded buffer');
assert.match(server, /tail -n 100/, 'playback log output must be capped');
assert.match(server, /URL REDACTED/, 'playback log must redact URLs');
assert.match(server, /launchMatch = url\.pathname\.match/, 'allowlisted app launch route matcher should exist');
assert.match(server, /const launchPackages = \{/, 'app launch package map should be fixed in source');
assert.match(server, /youtube: 'com\.google\.android\.youtube\.tv'/, 'YouTube launch must map to a fixed package');
assert.match(server, /projectivy: 'com\.spocky\.projengmenu'/, 'Projectivy launch must map to a fixed package');
assert.match(server, /monkey -p ' \+ packageName \+ ' 1/, 'app launch command must use the allowlisted package map');
assert.match(server, /Request body not accepted/, 'launch endpoint must reject request bodies');
assert.doesNotMatch(server, /Access-Control-Allow-Origin/i, 'bridge must not enable cross-origin access');
assert.doesNotMatch(server, /req\.on\(['"]data['"]/, 'server must not accept arbitrary request bodies');
assert.match(html, /X-X96-Token/, 'dashboard must send the pairing token in a request header');
assert.match(html, /sessionStorage\.setItem\('x96-slim-token'/, 'token should be stored only for the current tab session');
assert.match(html, /async function exportBaseline\(/, 'baseline export control should be functional');

console.log('X96 bridge security and dashboard contract checks passed.');
