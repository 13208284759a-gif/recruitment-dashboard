'use strict';
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const parts=(process.env.DASH_PASSWORD_CHECK||'').split(':');
const ready=parts.length===3&&parts.every(x=>/^[a-f0-9]+$/.test(x))&&parts[0].length===32&&parts[1].length===64&&parts[2].length===64;
const secret=ready?Buffer.from(parts[2],'hex'):null;
const lifetime=30*24*60*60*1000;
const attempts=new Map(); let inflight=0;
const flags='; Path=/; HttpOnly; SameSite=Lax'+(process.env.RENDER?'; Secure':'');
const login=(res,code=200,note='')=>{
 res.writeHead(code,{'Content-Type':'text/html; charset=utf-8'});
 res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>招聘看板登录</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#edf2fb;color:#162c54;font:16px system-ui}main{width:min(340px,calc(100vw - 92px));padding:32px;background:white;border:1px solid #dbe5f6;border-radius:18px;box-shadow:0 16px 52px #173b7916}h1{font-size:25px;margin:8px 0 10px}label{display:block;margin-top:20px}input,button{box-sizing:border-box;width:100%;font:inherit;border-radius:9px;padding:12px;margin-top:8px}input{border:1px solid #a7b7d2}button{background:#1649ad;border:0;color:white;font-weight:650;cursor:pointer}p{color:#4c6385}small{color:#a02820}</style><main><p>RECRUITMENT COMMAND CENTER</p><h1>创新药招聘看板</h1><p>输入访问密码，查看招聘与业绩。</p><form action="/login" method="post"><label for="password">访问密码</label><input id="password" name="password" type="password" maxlength="128" autocomplete="current-password" required autofocus><button>进入看板</button></form><p><small role="status">${note}</small></p></main></html>`);
};
const send=(r,status,body)=>{r.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});r.end(JSON.stringify(body));};
function matching(a,b){return a.length===b.length&&crypto.timingSafeEqual(a,b);}
function signature(v){return crypto.createHmac('sha256',secret).update(v).digest();}
function hasSession(req) {
 const val=(req.headers.cookie||'').match(/(?:^|;\s*)recruit_session=(\d{13}\.[a-f0-9]{32})\.([a-f0-9]{64})(?:;|$)/);
 if(!val) return false;
 const t=Number(val[1].slice(0,13)); return t>Date.now()&&t<Date.now()+lifetime+60000&&matching(signature(val[1]),Buffer.from(val[2],'hex'));
}
async function guard(req,res,url) {
 res.setHeader('Cache-Control','private, no-store, max-age=0');
 res.setHeader('Vary','Cookie');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('X-Frame-Options','DENY');
 if(!ready){send(res,503,{error:'看板暂不可用'});return false;}
 if(url.pathname==='/logout'&&req.method==='POST'){
   res.setHeader('Set-Cookie','recruit_session=; Max-Age=0'+flags);res.writeHead(303,{Location:'/'}).end();return false;
 }
 if(url.pathname==='/login'&&req.method==='POST') {
  const ct=req.headers['content-type']||'';
  if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(ct)||Number(req.headers['content-length']||0)>1024||req.headers['sec-fetch-site']==='cross-site'){login(res,400,'请从看板页面输入密码。');return false;}
  const ip=(process.env.RENDER?String(req.headers['x-forwarded-for']||'').split(',').at(-1).trim():null)||req.socket.remoteAddress||'unknown';
  const now=Date.now();
  for(const [k,v] of attempts) if(v.until<=now) attempts.delete(k);
  const v=attempts.get(ip)||{count:0,until:now+600000};
  if(inflight>=4||v.count>=8||attempts.size>=4000&&!attempts.has(ip)){res.setHeader('Retry-After','600');login(res,429,'尝试次数过多，请十分钟后再试。');return false;}
  v.count++;attempts.set(ip,v);inflight++;
  try {
    let n=0; const chunks=[];
    for await(const chunk of req){n+=chunk.length;if(n>1024){req.destroy();return false;}chunks.push(chunk);}
    const password=new URLSearchParams(Buffer.concat(chunks).toString()).get('password');
    if(!password||password.length>128||!matching(await scrypt(password,Buffer.from(parts[0],'hex'),32),Buffer.from(parts[1],'hex'))){login(res,401,'密码不正确，请再试一次。');return false;}
    attempts.delete(ip);
    const token=(Date.now()+lifetime)+'.'+crypto.randomBytes(16).toString('hex');
    res.setHeader('Set-Cookie','recruit_session='+token+'.'+signature(token).toString('hex')+'; Max-Age='+Math.floor(lifetime/1000)+flags);
    res.writeHead(303,{Location:'/'}).end();
  } catch {if(!res.headersSent)login(res,400,'请求失败，请重新打开看板。');}
  finally{inflight--;}
  return false;
 }
 if(!hasSession(req)){
  if(url.pathname==='/'||url.pathname==='/index.html'||url.pathname==='/login')login(res);
  else send(res,401,{error:'请登录后查看'});
  return false;
 }
 if(url.pathname==='/login'){res.writeHead(303,{Location:'/'}).end();return false;}
 return true;
}
module.exports={guard};
