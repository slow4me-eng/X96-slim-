'use strict';
const http=require('http'), os=require('os'), {execFile}=require('child_process'), crypto=require('crypto'), fs=require('fs'), path=require('path');
const PORT=8765, ROOT=path.resolve(__dirname,'..'), TOKEN_FILE=path.join(__dirname,'pairing-token');
let token=process.env.X96_TOKEN||'';
if(!token){try{token=fs.readFileSync(TOKEN_FILE,'utf8').trim()}catch(_){}}
if(!token){token=crypto.randomBytes(24).toString('hex');try{fs.writeFileSync(TOKEN_FILE,token,{mode:0o600})}catch(_){};console.log('PAIRING TOKEN (keep private): '+token)}
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const send=(res,status,obj)=>{res.writeHead(status,headers);res.end(JSON.stringify(obj))};
function rootCmd(line,timeout=6000){return new Promise(resolve=>execFile('su',['-c',line],{timeout,maxBuffer:1048576},(e,out,err)=>resolve({ok:!e,output:String(out||'').trim(),error:e?String(err||e.message).trim():''})))}
const getprop=k=>rootCmd('getprop '+k).then(x=>x.output);
async function overview(){const keys=['ro.product.model','ro.build.version.release','ro.build.display.id','ro.board.platform','ro.product.cpu.abi'];const vals=await Promise.all(keys.map(getprop));return Object.fromEntries(keys.map((k,i)=>[k,vals[i]]))}
async function diagnostics(){const [mem,disk,uptime,thermal]=await Promise.all([rootCmd('cat /proc/meminfo'),rootCmd('df -h /data'),rootCmd('cat /proc/uptime'),rootCmd('for f in /sys/class/thermal/thermal_zone*/temp; do [ -r "$f" ] && echo "$f: $(cat "$f")"; done')]);return {memory:mem.output,storage:disk.output,uptime:uptime.output,thermal:thermal.output}}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&!url.pathname.startsWith('/api/')&&url.pathname!=='/health'){
  const rel=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1)),target=path.resolve(ROOT,rel);
  if(!target.startsWith(ROOT+path.sep))return send(res,403,{error:'Forbidden'});
  return fs.readFile(target,(e,data)=>{if(e){res.writeHead(404);return res.end('Not found')}const ext=path.extname(target),types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json'};res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data)});
 }
 if(url.pathname==='/health'&&req.method==='GET')return send(res,200,{ok:true,name:'X96 Slim bridge',version:1});
 if(!['/api/overview','/api/diagnostics','/api/apps'].includes(url.pathname))return send(res,404,{error:'Not found'});
 if(req.headers['x-x96-token']!==token)return send(res,401,{error:'Pairing token required'});
 try{
  if(url.pathname==='/api/overview')return send(res,200,{ok:true,device:await overview()});
  if(url.pathname==='/api/diagnostics')return send(res,200,{ok:true,diagnostics:await diagnostics()});
  if(url.pathname==='/api/apps')return send(res,200,{ok:true,apps:await rootCmd('pm list packages -3')});
 }catch(e){return send(res,500,{error:String(e.message||e)})}
});
server.listen(PORT,'0.0.0.0',()=>console.log('X96 Slim bridge on '+PORT+'; LAN: '+Object.values(os.networkInterfaces()).flat().filter(x=>x&&x.family==='IPv4'&&!x.internal).map(x=>x.address).join(', ')));
