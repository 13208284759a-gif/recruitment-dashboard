import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {parse,clean,cellDate} from './schedule-parse.mjs';
const datefmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
const allowedResults=new Set(['通过','不通过','待定']);
const appHost='https://open.feishu.cn/open-apis/';
const cookieFlags='Path=/; Secure; HttpOnly; SameSite=Lax';
const SESSION='__Host-interview-workbench';
const SESSION_TTL=30*24*60*60;
const hash=x=>createHash('sha256').update(x).digest('hex');
const idFor=(g,r)=>hash(JSON.stringify([g.id,r.id]));
const clientUuid=s=>{const h=hash(s);return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32)};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const resp=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const setCookie=(name,value)=>name+'='+value+'; '+cookieFlags;
const bad=(status,message)=>Object.assign(new Error(message),{status});
const col=i=>i>26?col(Math.floor((i-1)/26))+col((i-1)%26+1):String.fromCharCode(64+i);
const get=(g,r,k)=>r.cells[g.columns.indexOf(k)]||'';
const headerKey=v=>clean(v).normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const aliases=(g,r,labels)=>{
 const allowed=new Set(labels.map(headerKey));
 return clean(r.cells[g.columns.findIndex(k=>allowed.has(headerKey(k)))]);
};
function availability(groups){
 return groups.flatMap(g=>g.rows.flatMap(r=>{
  const state=aliases(g,r,['面试状态','面试安排状态','安排状态','状态','备注']);
  const time=aliases(g,r,['面试时间','时间','时间段']);
  if(!time||/取消|撤销|作废|改期待定|待定|未排期/.test(state+time))return [];
  const rosterId=aliases(g,r,['候选人编号','候选人ID','看板候选人编号']);
  const role=aliases(g,r,['拟匹配职位','拟匹配岗位','应聘岗位','岗位']);
  const team=aliases(g,r,['拟匹配部门','部门']);
  const base=aliases(g,r,['工作地点','岗位Base地','岗位地','Base地']);
  return rosterId||r.name&&role&&team&&base?[{rosterId,name:r.name,role,team,base}]:[];
 }));
}
function cutoff(date){return datefmt.format(date);}
// Last sections can contain notes or a draft below the actual timetable.
// Describe the layout without logging the text in any cell.
function rowLayout(matrix,start,r,merges){
 const index=r.sourceRow-1;
 const line=matrix[index]||[];
 const filled=line.flatMap((v,i)=>clean(v)?[col(i+1)]:[]);
 let blankBefore=0;
 for(let j=index-1;j>=0&&!(matrix[j]||[]).some(v=>clean(v));j--)blankBefore++;
 const row0=start+index-1;
 const intersects=c=>Array.isArray(merges)&&merges.some(m=>
  m.start_row_index<=row0&&row0<m.end_row_index&&m.start_column_index<=c&&c<m.end_column_index);
 return {
  filled,blankBefore,dateCol:r.dateCol==null?'':col(r.dateCol+1),nameCol:col(r.nameCol+1),
  dateMerge:intersects(r.dateCol),nameMerge:intersects(r.nameCol)
 };
}
function titleDate(s,year){
 const m=clean(s).normalize('NFKC').match(/^面试安排表\s*\(\s*(?:(20\d{2})[年./-])?(\d{1,2})[月./-]\s*(\d{1,2})(?!\d)/);
 if(!m)return '';
 const d=new Date(Date.UTC(Number(m[1]||year),Number(m[2])-1,Number(m[3])));
 return d.getUTCDate()===Number(m[3])&&d.getUTCMonth()===Number(m[2])-1?d.toISOString().slice(0,10):'';
}
export function scheduleService(env=process.env,{upstream=fetch,now=()=>new Date()}={}){
 const origin=env.INTERVIEW_ORIGIN;
 const passwordHash=env.INTERVIEW_PASSWORD_HASH;
 const secretFields=[env.INTERVIEW_FEISHU_APP_ID,env.INTERVIEW_FEISHU_APP_SECRET,env.INTERVIEW_SOURCE_TOKEN,env.INTERVIEW_SOURCE_SHEET,env.INTERVIEW_RESULT_BASE,env.INTERVIEW_RESULT_TABLE];
 const configured=()=>env.INTERVIEW_ENABLED==='1'&&/^https:\/\/[^/]+$/.test(origin||'')&&env.INTERVIEW_SESSION_SECRET?.length>=32&&secretFields.every(v=>typeof v==='string'&&v.length>0)&&/^[a-f0-9]{64}$/.test(passwordHash||'');
 const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
 const sign=s=>createHmac('sha256',env.INTERVIEW_SESSION_SECRET).update(s).digest('base64url');
 function pack(o){const s=Buffer.from(JSON.stringify(o)).toString('base64url');return s+'.'+sign(s);}
 function unpack(req,name){
  try{
   const v=(req.headers.get('cookie')||'').split(/;\s*/).find(c=>c.startsWith(name+'='))?.slice(name.length+1);if(!v||v.length>4096)return null;
   const [s,h,extra]=v.split('.');if(!s||!h||extra!==undefined)return null;
   const a=Buffer.from(sign(s)),b=Buffer.from(h);if(a.length!==b.length||!timingSafeEqual(a,b))return null;
   const o=JSON.parse(Buffer.from(s,'base64url').toString());return o.exp>now().getTime()?o:null;
  }catch{return null;}
 }
 const actor={role:'leader',open:'link-leader',name:'面试工作台（共用入口）'};
 const cookieActor=req=>{
  const o=unpack(req,SESSION);
  return o&&same(o.key,hash(sign(passwordHash)))?actor:null;
 };
 async function api(path,{token,method='GET',body}={}){
  const out=await upstream(appHost+path,{method,redirect:'error',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(14000)});
  const j=await out.json();if(!out.ok||j.code!==0)throw bad(502,'飞书暂时无法完成该操作。');return j;
 }
 let cachedToken;
 async function token(){if(cachedToken?.until>now().getTime())return cachedToken.value;const j=await api('auth/v3/tenant_access_token/internal',{method:'POST',body:{app_id:env.INTERVIEW_FEISHU_APP_ID,app_secret:env.INTERVIEW_FEISHU_APP_SECRET}});if(!j.tenant_access_token)throw bad(502,'飞书应用没有返回访问凭证。');cachedToken={value:j.tenant_access_token,until:now().getTime()+Math.max(0,Math.min(j.expire??600,600)-60)*1000};return cachedToken.value;}
 const sheetPath=()=>`sheets/v2/spreadsheets/${encodeURIComponent(env.INTERVIEW_SOURCE_TOKEN)}/values/`;
 const resultPath=()=>`bitable/v1/apps/${encodeURIComponent(env.INTERVIEW_RESULT_BASE)}/tables/${encodeURIComponent(env.INTERVIEW_RESULT_TABLE)}/records`;
 let scheduleCache=null, inFlight=null;
 async function pullSchedules(t,day){
  const f=encodeURIComponent(env.INTERVIEW_SOURCE_TOKEN),sid=env.INTERVIEW_SOURCE_SHEET;
  const sh=(await api(`sheets/v3/spreadsheets/${f}/sheets/query`,{token:t})).data?.sheets?.find(s=>s.sheet_id===sid&&s.title.trim()==='面试安排表');
  if(!sh)throw bad(502,'未找到指定的面试安排表。');
  const {row_count:n,column_count:cols}=sh.grid_properties;
  if(n>20000||cols>150||n<1)throw bad(502,'安排页签范围有变化，请管理员核查。');
  async function range(r,c,end){
   const rg=encodeURIComponent(`${sid}!A${r}:${end}${c}`);
   return (await api(sheetPath()+rg+'?valueRenderOption=FormattedValue',{token:t})).data?.valueRange?.values??[];
  }
  const titles=[],year=Number(day.slice(0,4));
  let current=null;
  // Read the light index first. Prefer an explicit year in the heading, then
  // a dated row matching its month/day. Do not let a stray first row set it.
  for(let base=1;base<=n;base+=2000){
   const matrix=await range(base,Math.min(n,base+1999),'B');
   matrix.forEach((r,j)=>{
    const label=clean(r[0]);
    if(label.startsWith('面试安排表')){
     const explicit=label.normalize('NFKC').match(/^面试安排表\s*\(\s*(20\d{2})[年./-]/);
     current={row:base+j,label,explicit:Number(explicit?.[1]),years:new Set(),matching:new Set(),hasCurrent:false};
     titles.push(current);return;
    }
    if(!current)return;
    const full=cellDate(r[1]);
    if(!full)return;
    const y=Number(full.slice(0,4));
    current.years.add(y);
    if(full===titleDate(current.label,y))current.matching.add(y);
    if(full>=day)current.hasCurrent=true;
   });
  }
  const sections=[],issues=[],formats=[],holds=[],counts=new Map();
  for(const [i,s] of titles.entries()){
   const anchor=s.explicit||(s.matching.size===1?[...s.matching][0]:s.years.size===1?[...s.years][0]:null);
   const y=anchor||year;
   const expected=titleDate(s.label,y);
   if((!expected||expected<day)&&!s.hasCurrent)continue;
   const end=titles[i+1]?.row-1||n;
   if(end-s.row>2000)throw bad(502,'面试安排区段过长，请核对标题。');
   const rows=await range(s.row,end,col(cols));
   for(const g of parse(rows,y)){
    const titleOk=!!expected&&g.date===expected&&g.title===s.label;
    const section={...g,row:s.row+g.row-1,rows:[]};
    if(titleOk)counts.set(g.id,(counts.get(g.id)||0)+1);
    sections.push({section,titleOk,expected,anchor,y,source:g.rows,start:s.row,matrix:rows});
   }
  }
  const groups=[];
  for(const {section:g,titleOk,expected,anchor,y,source,start,matrix} of sections){
   for(const r of source){
    const raw=aliases(g,r,['面试日期','日期']);
    const actual=cellDate(raw,y);
    if(expected<day&&actual<day)continue;
    const row=start+r.sourceRow-1;
    const reason=!titleOk?'title':counts.get(g.id)>1?'duplicate':!raw?'missing':
     !actual?'invalid':!anchor?'year':actual!==expected?'mismatch':'';
    if(reason){
     const time=aliases(g,r,['面试时间','时间','时间段']);
     const layout=reason==='missing'?rowLayout(matrix,start,r,sh.merges):undefined;
     const isolated=layout?.blankBefore>0&&!layout.dateMerge&&!time&&layout.filled.length===1;
     issues.push({row,expected,actual,reason,layout,isolated,name:isolated?'':r.name,time});
     // A booked time still blocks duplicate scheduling while its date is checked.
     holds.push(...availability([{columns:g.columns,rows:[r]}]));
     continue;
    }
    // Only record counts and row numbers for dates rejected by the legacy check.
    if(!/^(20\d\d)[年/.-](\d{1,2})[月/.-](\d{1,2})/.test(get(g,r,'面试日期'))){
     formats.push({row,kind:get(g,r,'面试日期')?'format':'header'});
    }
    g.rows.push({id:idFor(g,r),name:r.name,cells:r.cells});
   }
   if(g.rows.length)groups.push(g);
  }
  groups.sort((a,b)=>a.date.localeCompare(b.date)||a.row-b.row);
  return {groups,issues,formats,holds,day};
 }
 async function schedules(t,{force=false}={}){
  const day=cutoff(now());
  if(!force&&scheduleCache?.day===day&&now().getTime()-scheduleCache.at<25000)return scheduleCache.data;
  if(!force&&inFlight?.day===day)return inFlight.promise;
  const pending={day};
  pending.promise=pullSchedules(t,day).then(data=>{
   if(inFlight===pending)scheduleCache={day,data,at:now().getTime()};
   return data;
  }).finally(()=>{if(inFlight===pending)inFlight=null;});
  inFlight=pending;return pending.promise;
 }
 function sanitizeReview(fields){
  const key=clean(fields['反馈键']).split(':')[0],result=clean(fields['面试结果']),stamp=clean(fields['提交时间']);
  return /^[a-f0-9]{64}$/.test(key)&&allowedResults.has(result)&&Number.isFinite(Date.parse(stamp))?{key,result,stamp,comment:clean(fields['评价']),reviewer:clean(fields['反馈人'])}:null;
 }
 async function loadReviews(t,groups){
  const eligible=new Set(groups.flatMap(g=>g.rows.map(r=>r.id))),latest=new Map();
  for(const date of new Set(groups.map(g=>g.date))){
   let page='';const seen=new Set();
   do{
    const params=new URLSearchParams({page_size:'200'});if(page)params.set('page_token',page);
    const m=(await api(resultPath()+'/search?'+params,{method:'POST',token:t,body:{filter:{conjunction:'and',conditions:[{field_name:'面试日期',operator:'is',value:[date]}]}}})).data;
    for(const item of m?.items??[]){
     const row=sanitizeReview(item.fields??{});
     if(row&&eligible.has(row.key)&&(!latest.has(row.key)||latest.get(row.key).stamp<row.stamp))latest.set(row.key,row);
    }
    page=m?.has_more?m.page_token:'';
    if((m?.has_more&&!page)||(page&&seen.has(page))||seen.size>99)throw bad(502,'反馈记录未读取完整。');
    if(page)seen.add(page);
   }while(page);
  }
  return latest;
 }
 async function readSchedule(force=false){
  const t=await token();
  const data=await schedules(t,{force});
  const feedback=Object.fromEntries(await loadReviews(t,data.groups));
  return {...data,feedback};
 }
 // Prime the existing cache on startup. Never log cells, names, or reviews.
 async function warmup(){
  if(!configured())return;
  try{
   const {groups,issues,formats,day}=await readSchedule();
   const sessions=groups.map(g=>({date:g.date,row:g.row,count:g.rows.length}));
   console.info('schedule-check',JSON.stringify({
    day,sessions:sessions.slice(0,16),today:groups.reduce((n,g)=>n+(g.date===day?g.rows.length:0),0),
    pending:issues.length,issues:issues.slice(0,20).map(({row,reason,expected,actual,layout})=>({row,reason,expected,actual,layout})),
    normalized:formats.length,formats:formats.slice(0,8)
   }));
  }catch(e){console.warn('schedule-check failed',Number(e?.status)||503);}
 }
 async function readBatch(req){
  if(req.headers.get('origin')!==origin||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')??''))throw bad(403,'请求来源未授权。');
  const rd=req.body?.getReader();if(!rd)throw bad(400,'未收到批量数据。');
  const chunks=[];let n=0;
  while(true){const {value,done}=await rd.read();if(done)break;n+=value.length;if(n>128000){await rd.cancel();throw bad(413,'提交内容过长。');}chunks.push(value);}
  let b;try{b=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw bad(400,'反馈格式不正确。');}
  if(!b||!uuid.test(b.batchId)||typeof b.groupId!=='string'||!Array.isArray(b.rows)||!b.rows.length||b.rows.length>80)throw bad(400,'反馈批次不正确。');
  const seen=new Set();for(const r of b.rows){
   if(!r||typeof r.id!=='string'||!/^[a-f0-9]{64}$/.test(r.id)||seen.has(r.id)||!allowedResults.has(r.result)||typeof r.comment!=='string'||r.comment.length>800)throw bad(400,'存在无效或重复的反馈。');seen.add(r.id);
  }return b;
 }
 let writes=Promise.resolve(),queued=0;
 async function saveBatch(t,actor,b){
  const {groups:live}=await schedules(t,{force:true});
  const g=live.find(g=>g.id===b.groupId);if(!g)throw bad(409,'场次已过期或已更新，请刷新。');
  const roster=new Map(g.rows.map(r=>[r.id,r]));
  if(b.rows.some(r=>!roster.has(r.id)))throw bad(409,'有候选人不在当前场次或授权范围，请刷新。');
  const batchStamp=now().toISOString(),ok=[],failed=[];
  for(const row of b.rows){
   const candidate=roster.get(row.id),comment=row.comment.trim();
   const op=clientUuid(JSON.stringify([actor.open,b.batchId,row.id,row.result,comment]));
   const ledgerKey=row.id+':'+op;
   const fields={'反馈键':ledgerKey,'面试日期':g.date,'场次':g.title,'面试时间':get(g,candidate,'面试时间'),'候选人':candidate.name,'岗位':get(g,candidate,'拟匹配职位'),'面试结果':row.result,'评价':comment,'反馈人':actor.name,'反馈人标识':actor.open,'提交时间':batchStamp};
   try{
    const check=async()=>{
     const m=(await api(resultPath()+'/search?page_size=5',{method:'POST',token:t,body:{filter:{conjunction:'and',conditions:[{field_name:'反馈键',operator:'is',value:[ledgerKey]}]}}})).data;
     return m?.items?.find(x=>clean(x.fields?.['反馈键'])===ledgerKey)?.fields;
    };
    let stored;
    try{
     const record=(await api(resultPath()+'?client_token='+op,{method:'POST',token:t,body:{fields}})).data?.record;
     if(!record?.record_id)throw Error();
     stored=(await api(resultPath()+'/'+encodeURIComponent(record.record_id),{token:t})).data?.record?.fields;
    }catch{stored=await check();}
    if(clean(stored?.['反馈键'])!==ledgerKey||clean(stored?.['面试结果'])!==row.result||clean(stored?.['评价'])!==comment||clean(stored?.['反馈人标识'])!==actor.open||!Number.isFinite(Date.parse(clean(stored?.['提交时间']))))throw Error();
    ok.push({id:row.id,result:row.result,comment,stamp:clean(stored['提交时间']),reviewer:actor.name});
   }catch{failed.push(row.id);}
  }
  return {ok,failed};
 }
 async function handle(req){
  const url=new URL(req.url),p=url.pathname;
  if(p!=='/api/interview-schedule'&&!p.startsWith('/api/interview-schedule/'))return null;
  if(!configured())return resp({error:'面试安排暂未开通，请联系管理员。'},503);
  try{
   if(p==='/api/interview-schedule/login'&&req.method==='POST'){
    if(req.headers.get('origin')!==origin||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')??''))throw bad(403,'请求来源未授权。');
    const reader=req.body?.getReader(),chunks=[];let size=0;
    if(!reader)throw bad(400,'请填写密码。');
    while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>256){await reader.cancel();throw bad(413,'密码格式无效。');}chunks.push(value);}
    let password;try{password=JSON.parse(Buffer.concat(chunks)).password;}catch{throw bad(400,'密码格式无效。');}
    if(typeof password!=='string'||password.length<12||password.length>80||!same(hash(password.trim()),passwordHash))throw bad(401,'密码不正确，请重试。');
    const out=resp({ok:true});out.headers.append('Set-Cookie',setCookie(SESSION,pack({key:hash(sign(passwordHash)),exp:now().getTime()+SESSION_TTL*1000})));
    return out;
   }
   const actor=cookieActor(req);if(!actor)return resp({error:'请先输入工作台密码。'},401);
   if(req.method==='GET'&&p==='/api/interview-schedule/availability'){
    const {groups,holds}=await schedules(await token());
    return resp({rows:availability(groups).concat(holds)});
   }
   if(req.method==='GET'&&p==='/api/interview-schedule'){
    const {groups,issues,feedback}=await readSchedule(url.searchParams.get('refresh')==='1');
    return resp({groups,issues,feedback,role:actor.role});
   }
   if(req.method==='POST'&&p==='/api/interview-schedule/feedback'){
    if(actor.role!=='leader')throw bad(403,'此账号只可查看，不能提交。');
    const batch=await readBatch(req);if(queued>=4)throw bad(429,'提交较多，请稍后重试。');
    queued++;
    const job=writes.then(async()=>saveBatch(await token(),actor,batch));writes=job.catch(()=>{});
    try{return resp(await job);}finally{queued--;}
   }
   return resp({error:'未找到对应操作。'},404);
  }catch(e){return resp({error:e.status?e.message:'操作未完成，请稍后重试。'},e.status??503);}
 }
 return {handle, warmup, authorized:req=>Boolean(configured()&&cookieActor(req))};
}
