import { readFileSync, writeFileSync } from 'node:fs';
export const clean=v=>v==null?'':Array.isArray(v)?v.map(clean).join(''):typeof v==='object'?clean(v.text??v.value??v.name):String(v).trim();
const compact=v=>clean(v).normalize('NFKC').replace(/\s+/g,'');
const isName=v=>['姓名','候选人姓名','人选姓名'].includes(compact(v));
const isDate=v=>['面试日期','日期'].includes(compact(v));
const isTime=v=>['面试时间','时间','时间段'].includes(compact(v));
// A title can contain a time span. A date cell must describe one day.
export function cellDate(value,year){
 const text=clean(value).normalize('NFKC');
 const m=text.match(/^(?:(20\d\d)\s*[年./-]\s*)?(\d{1,2})\s*[月./-]\s*(\d{1,2})日?(?:\s*(?:\(|\[)?(?:周|星期)[一二三四五六日天](?:\)|\])?)?(?:(?:T|\s+)\d{1,2}:\d{2}(?::\d{2})?)?$/);
 if(!m)return '';
 const [y,mo,d]=[Number(m[1]||year),+m[2],+m[3]];
 const dt=new Date(Date.UTC(y,mo-1,d));
 return dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d?dt.toISOString().slice(0,10):'';
}
function dateInfo(s,year){
 const t=clean(s).normalize('NFKC');
 const iso=t.match(/(20\d\d)[年./-]\s*(\d{1,2})[月./-]\s*(\d{1,2})/);
 const md=t.match(/(\d{1,2})[月./-]\s*(\d{1,2})(?!\d)/);
 const a=iso?iso.slice(1).map(Number):md?[year,+md[1],+md[2]]:null;
 if(!a)return '';
 const [y,m,d]=a;const x=new Date(Date.UTC(y,m-1,d));return x.getUTCMonth()===m-1&&x.getUTCDate()===d?x.toISOString().slice(0,10):'';
}
function run(matrix,year){
 const groups=[];let section=null,heads=null;
 for(const [i,line0] of matrix.entries()){
  const line=line0.map(clean), values=line.filter(Boolean);
  if(!values.length)continue;
  const title=values.find(v=>/^(?:(?:20\d\d)[年./-])?(?:\d{1,2}[月./-]\d{1,2}日?\s*)?面试安排表/.test(v));
  if(title&&values.length<=3){section={title, date:dateInfo(title,year), columns:[],rows:[],row:i+1};groups.push(section);heads=null;continue;}
  if(line.some(isName)&&line.some(v=>isDate(v)||isTime(v))){
   if(!section)continue;
   heads=line.map((name,col)=>({name,col})).filter(x=>x.name&&!['面试结果','评价'].includes(compact(x.name)));
   section.columns=heads.map(x=>x.name);
   continue;
  }
  if(!section||!heads)continue;
  const ni=heads.find(x=>isName(x.name)).col;const name=line[ni];
  if(!name||isName(name)||/^(?:合计|总计|小计|备注|\d+)$/.test(name))continue;
  const di=heads.find(x=>isDate(x.name))?.col, ti=heads.find(x=>isTime(x.name))?.col, fi=heads.find(x=>/职位|岗位/.test(x.name))?.col;
  const d=di==null?'':cellDate(line[di],year);
  if(!section.date&&d)section.date=d;
  const time=ti==null?'':line[ti];
  const rowId=JSON.stringify([d||section.date,time||'',name,fi==null?'':line[fi]||'']);
  section.rows.push({id:rowId,cells:heads.map(x=>line[x.col]||''),name,sourceRow:i+1,dateCol:di,nameCol:ni});
 }
 const valid=groups.filter(g=>g.columns.length&&g.rows.length);
 for(const g of valid){
  const ctr={};
  for(const row of g.rows){const n=(ctr[row.id]||0)+1;ctr[row.id]=n;row.id+='|'+n;}
  g.id=JSON.stringify([g.date,g.title]);
 }
 const duplicate=new Set();
 for (const group of valid) {
  if(duplicate.has(group.id))throw new Error('存在同标题同日期的场次，需核对后导入，避免混写反馈。');
  duplicate.add(group.id);
 }
 return valid.sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.row-b.row);
}
export {run as parse};
if(process.argv[1]?.endsWith('/parse.mjs')&&process.argv[2]){
 const a=JSON.parse(readFileSync(process.argv[2],'utf8'));
 const s=run(a,Number(process.argv[4])||2026);
 if (!s.length)throw new Error('未识别到含候选人的面试安排分段。');
 writeFileSync(process.argv[3],JSON.stringify(s,null,2));
}
