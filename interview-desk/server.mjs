import { createServer } from 'node:http';
import worker from './worker.mjs';
import {scheduleService} from './schedule-api.mjs';
import {decorate} from './schedule-ui.mjs';
import {Readable} from 'node:stream';
const interviews=scheduleService();
if(process.env.RENDER)void interviews.warmup();

const env = {
  ROSTER_SOURCE_TOKEN: process.env.INTERVIEW_SOURCE_TOKEN,
  FEISHU_APP_ID: process.env.INTERVIEW_FEISHU_APP_ID,
  FEISHU_APP_SECRET: process.env.INTERVIEW_FEISHU_APP_SECRET,
};

createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, 'http://localhost');
    if(url.pathname==='/api/interview-schedule'||url.pathname.startsWith('/api/interview-schedule/')){
      const req=new Request(url,{method:incoming.method,headers:incoming.headers,...(['GET','HEAD'].includes(incoming.method)?{}:{body:Readable.toWeb(incoming),duplex:'half'})});
      const res=await interviews.handle(req), out=Object.fromEntries(res.headers);
      const cookies=res.headers.getSetCookie?.()??[res.headers.get('set-cookie')].filter(Boolean);
      if(cookies.length)out['set-cookie']=cookies;
      outgoing.writeHead(res.status,out).end(Buffer.from(await res.arrayBuffer()));
      return;
    }
    if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
      outgoing.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const request = new Request(url, {method:'GET',headers:incoming.headers});
    const authorized=interviews.authorized(request);
    const shell=url.pathname==='/'||url.pathname==='/index.html';
    const guards={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
    if(url.pathname==='/api/roster'&&!authorized){
      outgoing.writeHead(401,{...guards,'Content-Type':'application/json; charset=utf-8'}).end(incoming.method==='HEAD'?undefined:JSON.stringify({error:'请先输入工作台密码。'}));
      return;
    }
    if(shell&&!authorized){
      const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>面试工作台</title><style>body{background:#f7f7f1;color:#142d24;font:16px system-ui,sans-serif;margin:0;display:grid;min-height:85vh;place-items:center}main{box-sizing:border-box;width:min(100%,430px);padding:30px}label{display:block;margin:0 0 8px}input,button{box-sizing:border-box;width:100%;padding:12px;border:1px solid #aab6af;border-radius:8px;font:inherit}button{margin-top:12px;background:#244d3c;color:#fff;cursor:pointer}p{line-height:1.6;min-height:1.6em;color:#85352a}</style><main><h1>面试工作台</h1><form id="login"><label for="password">工作台密码</label><input id="password" type="password" autocomplete="current-password" maxlength="80" required><button>进入工作台</button><p id="state" role="status"></p></form></main><script>
const form=document.getElementById('login'),input=document.getElementById('password'),state=document.getElementById('state'),button=form.querySelector('button');
if(location.hash)window.history.replaceState(null,'',location.pathname);
form.addEventListener('submit',async event=>{
 event.preventDefault();
 button.disabled=true;state.textContent='';
 try{
  const response=await fetch('/api/interview-schedule/login',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:input.value})});
  if(!response.ok){const data=await response.json();throw Error(data.error);}
  input.value='';location.replace('/');
 }catch(error){state.textContent=error.message||'暂时无法打开工作台，请重试。';input.focus();input.select();}
 finally{button.disabled=false;}
});
</script></html>`;
      outgoing.writeHead(200,{...guards,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}).end(incoming.method==='HEAD'?undefined:html);return;
    }
    const response=await worker.fetch(request,env);
    const headers=Object.fromEntries(response.headers);
    if(process.env.INTERVIEW_ENABLED==='1'&&response.ok&&incoming.method==='GET'&&(url.pathname==='/'||url.pathname==='/index.html')&&(headers['content-type']||headers['Content-Type']||'').includes('text/html')){
      const html=decorate(await response.text());
      outgoing.writeHead(response.status,{...headers,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}).end(html);return;
    }
    outgoing.writeHead(response.status, headers);
    outgoing.end(incoming.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('暂时无法加载工作台');
  }
}).listen(Number(process.env.PORT || 10000), '0.0.0.0');
