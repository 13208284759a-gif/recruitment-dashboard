import { createServer } from 'node:http';
import worker from './worker.mjs';
import {scheduleService} from './schedule-api.mjs';
import {decorate} from './schedule-ui.mjs';
import {Readable} from 'node:stream';
const interviews=scheduleService();

const env = {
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
      outgoing.writeHead(401,{...guards,'Content-Type':'application/json; charset=utf-8'}).end(incoming.method==='HEAD'?undefined:JSON.stringify({error:'请通过你的专用链接打开面试工作台。'}));
      return;
    }
    if(shell&&!authorized){
      const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>面试工作台</title><style>body{background:#f7f7f1;color:#142d24;font:16px system-ui,sans-serif;margin:0;display:grid;min-height:85vh;place-items:center}main{padding:32px;max-width:440px}p{line-height:1.7}</style><main><h1>面试工作台</h1><p id="state" role="status">请通过你的专用链接打开面试工作台。</p></main><script>
const state=document.getElementById('state');
function useLink(){
 const match=location.hash.match(/^#interview-schedules=([A-Za-z0-9_-]{43})$/);
 if(!match)return;
 state.textContent='正在打开面试工作台…';
 window.history.replaceState(null,'',location.pathname);
 fetch('/api/interview-schedule/access',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:match[1]})}).then(async response=>{
   if(!response.ok){const data=await response.json();throw Error(data.error);}
   window.history.replaceState(null,'',location.pathname+'#interview-schedules');location.reload();
 }).catch(error=>{state.textContent=error.message||'无法打开，请重新点击原链接。';});
}
window.addEventListener('hashchange',useLink);useLink();
</script></html>`;
      outgoing.writeHead(200,{...guards,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"}).end(incoming.method==='HEAD'?undefined:html);return;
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

