'use strict';
const zlib=require('node:zlib');
let catalog;
function source() {
 if(catalog)return catalog;
 const n=Number(process.env.DASH_DATA_PARTS);
 if(!Number.isInteger(n)||n<1||n>300)throw new Error('Missing inputs');
 const b64=Array.from({length:n},(_,i)=>process.env['DASH_DATA_'+i]||'').join('');
 const x=JSON.parse(zlib.gunzipSync(Buffer.from(b64,'base64'),{maxOutputLength:4_000_000}));
 if(!x.perf?.national||!x.dates||!x.cities||!x.basis)throw new Error('Invalid inputs');
 return catalog=x;
}
const zone=z=>({东一区:'东区',东二区:'东区'}[z]||z);
const key=(...x)=>x.join('|');
const pick=(o,ks)=>Object.fromEntries(ks.filter(k=>Object.hasOwn(o,k)).map(k=>[k,o[k]]));
const incoming=s=>[s?.managerName,s?.rawManagerName,s?.status].some(v=>String(v||'').includes('待入职'));
const active=i=>i.name&&!i.isVacant&&!/待招|待入职|空缺|待定|未配置|离职|待岗|待聘|暂缓|待签|空岗/.test(i.name);
const role=t=>({'大区经理':'area','地区经理':'district','医学信息沟通专员':'rep'}[t]||'other');
function linkDashboard(raw) {
 const {perf:history,dates,cities,basis,salesThrough}=source();
 const dashboard=structuredClone(raw);delete dashboard.interviewBoards;
 const {districtManagers,regionalManagers}=dashboard.roster;
 const aMap=new Map(regionalManagers.map(i=>[i.areaName,i.topRegion]));
 const sMap=new Map(dashboard.specialists.map(r=>[key(r.areaName,r.territory),r]));
 const info=sMap.get('北京西大区|北肿GC');
 const reversed=info&&districtManagers.find(m=>m.areaName==='北京西大区'&&String(m.title).includes('待入职')&&String(m.rawManagerName).includes('GC')&&m.title===info.rawManagerName);
 if(reversed) {
    for(const a of regionalManagers)if(a.areaName===reversed.areaName)a.territories=a.territories.map(t=>t===reversed.title?info.territory:t);
    Object.assign(reversed,pick(info,['managerName','rawManagerName','isVacant']),{title:info.territory,territories:[info.territory]});
 }
 dashboard.positions=dashboard.positions.map(r=>pick(r,['id','department','level','title','status','region','location','owner','channel']));
 const reps={},districts={};
 let ac=0;
 for (const [k,r] of sMap) {
   districts[k]=history.districts[k]??{c5:null,h2:null,reason:'历史表无同名地区'};
   for(const i of r.specialists) {
    if(!active(i))continue;
    ac++;
    const id=key(r.areaName,r.territory,i.name),old=history.reps[id];
    if (old && i.onboardDate && dates[id] && i.onboardDate===dates[id]) reps[id]=old;
    else reps[id]={c5:null,h2:null,kpi:null,reason:i.onboardDate>salesThrough?'数据截止后入职':'当期无同区域可核记录'};
   }
 }
 const perf={...history,reps,districts};
 const vacancies={areas:regionalManagers.filter(i=>i.isVacant&&!incoming(i)).map(i=>({area:i.areaName,region:zone(i.topRegion),status:'待招'})),cities:{北京:[],上海:[],广州:[]},review:{北京:[],上海:[],广州:[]}};
 const mMap=new Map(districtManagers.map(m=>[key(m.areaName,m.title),m]));
 for (const [k,r] of sMap){
   const city=cities[k]??(/^北京/.test(r.areaName)?'北京':/^上海/.test(r.areaName)?'上海':null);if(!city||!vacancies.cities[city])continue;
   const d=mMap.get(k),item={region:zone(r.topRegion),area:r.areaName,district:r.territory};
   if(d?.isVacant&&r.isVacant&&!incoming(d)&&!incoming(r)) vacancies.cities[city].push({...item,status:'待招',source:'花名册与专员表'});
   else if(r.isVacant&&!d&&!incoming(r)){
      const list=districtManagers.filter(m=>m.topRegion===r.topRegion),n=dashboard.summary[r.topRegion]?.districtManager;
      if(n?.planned===list.length+1&&n?.vacant===list.filter(x=>x.isVacant).length+1)
        vacancies.cities[city].push({...item,status:'待招',source:'专员表与编制汇总，花名册缺行'});
      else vacancies.review[city].push({...item,status:'待核',reason:'专员表待招，花名册缺行'});
   }else if(d&&(d.isVacant!==r.isVacant||incoming(d)!==incoming(r)))vacancies.review[city].push({...item,status:'待核',reason:'花名册与专员表状态不一致'});
 }
 const tab=raw.interviewBoards?.find(x=>x.name==='创新药销售核心待面');
 const candidates=(tab?.rows||[]).filter(r=>r['拟匹配部门']==='创新药销售部').map((r,i)=>{
  const name=r['候选人姓名'],position=r['拟匹配职位'],kind=role(position),region=r['区域'];
  const a=String(r['大区']||'').trim().replace(/大区$/,'')+'大区',area=aMap.get(a)===region?a:'';
  const market=String(r['拟定市场']||'').trim(),match=basis[key(kind,name,area,market)];
  const district=match&&sMap.has(key(area,match))?match:'';
  return {id:'p'+i,name,position,role:kind,region:zone(region),area,district,market,city:r['工作地点'],form:r['面试形式'],recommended:String(r['推荐时间']||'').slice(0,10),status:'待面池',match:district?'已核归属':area?'仅大区':'归属待核'};
 });
 const scores=Object.values(reps);
 const asOf=new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Shanghai'}).format(new Date(raw.meta.sourceUpdatedAt));
 const meta={asOf,salesThrough,candidateVerified:false,live:true,syncPending:!!raw.meta.syncPending,
  sourceUpdatedAt:raw.meta.sourceUpdatedAt,candidateSource:tab?'飞书招聘看板候选池；并非《待面人员情况表》电子原表':'当前飞书招聘数据未返回销售待面候选池',
  activeRepCount:ac,kpiCount:scores.filter(i=>Number.isFinite(i.kpi)).length,lowKpiCount:scores.filter(i=>Number.isFinite(i.kpi)&&i.kpi<70).length,
  notes:['编制和候选池沿用招聘看板飞书同步；业绩为用户提供的历史表。仅按同大区、地区、姓名及入职日期匹配在岗代表。','京沪穗空岗仅列有明确城市归属且状态核对一致的岗位；状态冲突单列待核。']};
 return {dashboard,perf,vacancies,candidates,meta};
}
module.exports={linkDashboard};
