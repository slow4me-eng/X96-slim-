'use strict';
// X96 Slim local bridge. Run only on the private home LAN.
const http = require('http');
const os = require('os');
const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const PORT = Number(process.env.PORT || 8765);
const TOKEN_FILE = path.join(__dirname, 'pairing-token');
let token = process.env.X96_TOKEN || '';
if (!token) {
  try { token = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (_) {}
}
if (!token) {
  token = crypto.randomBytes(24).toString('hex');
  try { fs.writeFileSync(TOKEN_FILE, token, { mode: 0o600 }); } catch (_) {}
  console.log('PAIRING TOKEN (keep private): ' + token);
}
const allow = new Set(['/health', '/api/overview', '/api/diagnostics', '/api/apps']);
const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': 'null',
  'Access-Control-Allow-Headers': 'Content-Type, X-X96-Token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'X-Content-Type-Options': 'nosniff'
};
function send(res, status, data) {
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}
function commandLine(line, timeout = 5000) {\n  return new Promise(resolve => execFile('su', ['-c', line], { timeout, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => resolve({ ok: !err, output: String(stdout || '').trim(), error: err ? String(stderr || err.message).trim() : '' })));\n}
function getprop(name) {
  return command('getprop', [name]).then(x => x.output);
}
async function overview() {
  const keys = ['ro.product.model','ro.build.version.release','ro.build.display.id','ro.board.platform','ro.product.cpu.abi'];
  const values = await Promise.all(keys.map(getprop));
  return Object.fromEntries(keys.map((k,i)=>[k,values[i]]));
}
async function diagnostics() {
  const [mem, disk, uptime, temps] = await Promise.all([
    command('cat',['/proc/meminfo']),
    command('df',['-h','/data']),
    command('cat',['/proc/uptime']),
    command('sh',['-c','for f in /sys/class/thermal/thermal_zone*/temp; do [ -r "$f" ] && echo "$f: $(cat "$f")"; done'])
  ]);
  return { memory: mem.output, storage: disk.output, uptime: uptime.output, thermal: temps.output };
}
async function apps() {
  return command('pm',['list','packages','-3']);
}
const server = http.createServer(async (req,res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, headers); return res.end(); }
  const url = new URL(req.url, 'http://localhost');\n  if (req.method === 'GET' && !url.pathname.startsWith('/api/') && url.pathname !== '/health') { const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)); const target = path.resolve(WEB_ROOT, rel); if (!target.startsWith(WEB_ROOT + path.sep)) return send(res,403,{error:'Forbidden'}); fs.readFile(target,(err,data)=>{ if(err){res.writeHead(404);return res.end('Not found');} const ext=path.extname(target); const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json'}; res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','Cache-Control':'no-store'});res.end(data); }); return; }
  if (url.pathname === '/health' && req.method === 'GET') return send(res,200,{ok:true,name:'X96 Slim local bridge',version:1});
  if (!allow.has(url.pathname)) return send(res,404,{error:'Not found'});
  if (req.headers['x-x96-token'] !== token) return send(res,401,{error:'Pairing token required'});
  try {
    if (url.pathname === '/api/overview') return send(res,200,{ok:true,device:await overview()});
    if (url.pathname === '/api/diagnostics') return send(res,200,{ok:true,diagnostics:await diagnostics()});
    if (url.pathname === '/api/apps') return send(res,200,{ok:true,apps:await apps()});
    return send(res,404,{error:'Not found'});
  } catch (e) { return send(res,500,{error:String(e.message || e)}); }
});
server.listen(PORT, '0.0.0.0', () => {
  console.log('X96 Slim bridge listening on port ' + PORT);
  console.log('LAN IPs: ' + Object.values(os.networkInterfaces()).flat().filter(x=>x && x.family==='IPv4' && !x.internal).map(x=>x.address).join(', '));
});
