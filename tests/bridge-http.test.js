const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const serverPath = path.join(root, 'bridge', 'server.js');
const port = 18765;
const token = 'ci-only-x96-bridge-token-0123456789-abcdef';

function request(method, route, headers = {}, body = '') {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: route,
      method,
      headers: Object.assign({ Host: '127.0.0.1:' + port }, headers),
      timeout: 2500
    }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: text }));
    });
    req.on('timeout', () => req.destroy(new Error('HTTP test request timed out')));
    req.on('error', reject);
    req.end(body);
  });
}

async function waitForServer(child) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Bridge exited before listening');
    try {
      const result = await request('GET', '/health');
      if (result.status === 200) return;
    } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Bridge did not become ready in 5 seconds');
}

async function main() {
  const child = spawn(process.execPath, [serverPath], {
    cwd: root,
    env: Object.assign({}, process.env, {
      PORT: String(port),
      X96_TOKEN: token
    }),
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { stderr += chunk; });

  try {
    await waitForServer(child);

    const health = await request('GET', '/health');
    assert.equal(health.status, 200, 'health route should be public and respond');
    assert.equal(JSON.parse(health.body).version, 4, 'health endpoint should report current bridge version');

    const dashboard = await request('GET', '/');
    assert.equal(dashboard.status, 200, 'local dashboard should be served');
    assert.match(dashboard.body, /X96 Slim/, 'dashboard response should contain the app title');

    const privateSource = await request('GET', '/bridge/server.js');
    assert.equal(privateSource.status, 404, 'bridge source must not be web-accessible');

    const unauthenticated = await request('GET', '/api/overview');
    assert.equal(unauthenticated.status, 401, 'device API should reject missing token');

    const untrustedHost = await request('GET', '/health', { Host: 'evil.example' });
    assert.equal(untrustedHost.status, 403, 'untrusted Host header should be rejected');

    const crossOrigin = await request('GET', '/health', { Origin: 'http://evil.example' });
    assert.equal(crossOrigin.status, 403, 'cross-origin browser request should be rejected');

    const secureOrigin = await request('GET', '/health', { Origin: 'https://127.0.0.1:' + port });
    assert.equal(secureOrigin.status, 403, 'HTTPS origin should not be accepted by local HTTP bridge');

    const allowedOrigin = await request('GET', '/health', { Origin: 'http://127.0.0.1:' + port });
    assert.equal(allowedOrigin.status, 200, 'same-origin local request should be accepted');

    const performanceNoToken = await request('GET', '/api/performance-sample');
    assert.equal(performanceNoToken.status, 401, 'CPU performance sample must require pairing authentication');

    const performanceWrongMethod = await request('POST', '/api/performance-sample');
    assert.equal(performanceWrongMethod.status, 405, 'CPU performance sample must remain read-only');

    const projectivyNoToken = await request('POST', '/api/experiments/projectivy-home');
    assert.equal(projectivyNoToken.status, 401, 'launcher experiment must require pairing authentication');

    const homeRestoreWrongMethod = await request('GET', '/api/experiments/home-restore');
    assert.equal(homeRestoreWrongMethod.status, 405, 'Home restore action must require POST');

    const experimentsNoToken = await request('GET', '/api/experiments');
    assert.equal(experimentsNoToken.status, 401, 'experiment status must require pairing authentication');

    const experimentWrongMethod = await request('GET', '/api/experiments/animations-half');
    assert.equal(experimentWrongMethod.status, 405, 'state-changing experiments must require POST');

    const experimentWithoutToken = await request('POST', '/api/experiments/animations-half');
    assert.equal(experimentWithoutToken.status, 401, 'animation experiment must require pairing authentication');

    const unknownExperiment = await request('POST', '/api/experiments/not-allowlisted', { 'X-X96-Token': token });
    assert.equal(unknownExperiment.status, 404, 'unknown experiment IDs must be rejected');

    const experimentBody = await request('POST', '/api/experiments/animations-half', {
      'X-X96-Token': token,
      'Content-Type': 'text/plain'
    }, 'arbitrary');
    assert.equal(experimentBody.status, 413, 'experiment actions must not accept arbitrary request bodies');

    const wrongMethod = await request('GET', '/api/launch/youtube');
    assert.equal(wrongMethod.status, 405, 'app launch endpoint should require POST');

    const betaWrongMethod = await request('GET', '/api/launch/smarttube-beta');
    assert.equal(betaWrongMethod.status, 405, 'SmartTube beta key should resolve through the fixed launch map');

    const fdroidWrongMethod = await request('GET', '/api/launch/smarttube-fdroid');
    assert.equal(fdroidWrongMethod.status, 405, 'SmartTube F-Droid key should resolve through the fixed launch map');

    const unknownLaunch = await request('POST', '/api/launch/not-allowed');
    assert.equal(unknownLaunch.status, 404, 'unknown app launch should not be accepted');

    const bodyRequest = await request('POST', '/api/launch/youtube', {
      'X-X96-Token': token,
      'Content-Type': 'text/plain'
    }, 'arbitrary');
    assert.equal(bodyRequest.status, 413, 'launch endpoint must reject request bodies');

    const wrongApiMethod = await request('POST', '/api/overview');
    assert.equal(wrongApiMethod.status, 405, 'read-only API must reject POST');

    const networkWrongMethod = await request('POST', '/api/network');
    assert.equal(networkWrongMethod.status, 405, 'network diagnostics must remain read-only');

    const unknownRemote = await request('POST', '/api/remote/arbitrary', { 'X-X96-Token': token });
    assert.equal(unknownRemote.status, 404, 'unknown remote actions must be rejected');

    const remoteWithoutToken = await request('POST', '/api/remote/home');
    assert.equal(remoteWithoutToken.status, 401, 'remote actions must require pairing authentication');

    const remoteWrongMethod = await request('GET', '/api/remote/home');
    assert.equal(remoteWrongMethod.status, 405, 'remote actions should require POST');

    const remoteBody = await request('POST', '/api/remote/home', {
      'X-X96-Token': token,
      'Content-Type': 'text/plain'
    }, 'arbitrary');
    assert.equal(remoteBody.status, 413, 'remote actions must reject request bodies');

    console.log('X96 bridge HTTP integration tests passed.');
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(resolve, 1500);
    });
  }

  if (stderr && /Error:|Unhandled/i.test(stderr)) {
    throw new Error('Bridge emitted unexpected stderr: ' + stderr);
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
