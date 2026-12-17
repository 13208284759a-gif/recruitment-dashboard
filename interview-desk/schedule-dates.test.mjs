import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {scheduleService} from './schedule-api.mjs';

const origin = 'https://desk.example.invalid';
const api = origin + '/api/interview-schedule';
const today = '2026-12-17';
const heading = d => ['面试安排表（' + d + '）'];
const header = ['序号','面试日期','面试时间','姓名','拟匹配职位','候选人编号','状态'];
const row = (name,date=today,time='09:00',state='') => [1,date,time,name,'测试岗',name+'-id',state];

async function fixture(matrix,merges=[]) {
  const password = randomUUID();
  const env = {
    INTERVIEW_ENABLED:'1', INTERVIEW_ORIGIN:origin,
    INTERVIEW_PASSWORD_HASH:createHash('sha256').update(password).digest('hex'),
    INTERVIEW_SESSION_SECRET:randomUUID(), INTERVIEW_FEISHU_APP_ID:'test-app',
    INTERVIEW_FEISHU_APP_SECRET:'test-only', INTERVIEW_SOURCE_TOKEN:'test-document',
    INTERVIEW_SOURCE_SHEET:'test-sheet', INTERVIEW_RESULT_BASE:'test-base',
    INTERVIEW_RESULT_TABLE:'test-table',
  };
  const calls = [], writes = [];
  const ok = data => Response.json({code:0,data});
  async function upstream(url,options) {
    const path = decodeURIComponent(new URL(url).pathname);
    calls.push(path);
    if(path.endsWith('/tenant_access_token/internal'))return Response.json({code:0,tenant_access_token:'test-only'});
    if(path.endsWith('/sheets/query'))return ok({sheets:[{
      sheet_id:'test-sheet',merges,title:'面试安排表',grid_properties:{row_count:matrix.length,column_count:header.length},
    }]});
    const match = path.match(/\/values\/test-sheet!A(\d+):([A-Z])(\d+)$/);
    if(match){
      const [,from,col,to] = match;
      const values = matrix.slice(Number(from)-1,Number(to)).map(r=>r.slice(0,col.charCodeAt(0)-64));
      return ok({valueRange:{values}});
    }
    if(path.endsWith('/records/search'))return ok({items:[],has_more:false});
    if(path.endsWith('/records') && options.method==='POST'){
      writes.push(JSON.parse(options.body).fields);
      return ok({record:{record_id:'test-record'}});
    }
    if(path.endsWith('/records/test-record'))return ok({record:{fields:writes.at(-1)}});
    throw new Error('Unexpected mock request '+path);
  }
  // 00:01 in Beijing, still the previous day in UTC.
  const service = scheduleService(env,{upstream,now:()=>new Date('2026-12-16T16:01:00Z')});
  const post = (path,body,cookie='')=>service.handle(new Request(api+path,{
    method:'POST',headers:{origin,'Content-Type':'application/json',cookie},body:JSON.stringify(body),
  }));
  const login = await post('/login',{password});
  assert.equal(login.status,200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const get = (path='',session=cookie)=>service.handle(new Request(api+path,{headers:{cookie:session}}));
  async function read(path='') {
    const res = await get(path);
    const body = await res.json();
    assert.equal(res.status,200,body.error);
    return body;
  }
  const submit = (g,r)=>post('/feedback',{groupId:g.id,batchId:randomUUID(),
    rows:[{id:r.id,result:'待定',comment:'测试'}]},cookie);
  return {get,read,submit,calls,writes};
}

test('authentication protects schedules, issues and availability before any upstream read',async()=>{
  const f = await fixture([heading('12月17日'),header,row('甲')]);
  for(const path of ['','/availability']){
    assert.equal((await f.get(path,'')).status,401);
    assert.equal((await f.get(path,'__Host-interview-workbench=invalid')).status,401);
  }
  assert.deepEqual(f.calls,[]);
});

test('a mismatch in a later session preserves today and unaffected peers with the true source row',async()=>{
  const f = await fixture([
    heading('12月16日'),header,row('上日','2026/12/16'),
    heading('12月17日'),header,row('甲'),
    heading('12月18日'),header,row('乙','2026/12/18'),[],row('丙','2026/12/19','15:00'),
  ]);
  const {groups,issues,feedback,role} = await f.read();
  assert.deepEqual(groups.map(g=>[g.date,g.rows.map(r=>r.name)]),[[today,['甲']],['2026-12-18',['乙']]]);
  assert.deepEqual(issues.map(i=>[i.row,i.reason,i.expected,i.actual]),[[11,'mismatch','2026-12-18','2026-12-19']]);
  assert.deepEqual(feedback,{});
  assert.equal(role,'leader');
  assert.deepEqual((await f.read()).issues,issues);
});

test('blank and impossible dates are read-only issues, valid rows still accept feedback',async()=>{
  const f = await fixture([heading('12月17日'),header,row('甲'),row('乙',''),row('丙','2026-02-30')]);
  const {groups,issues} = await f.read();
  assert.deepEqual(groups.flatMap(g=>g.rows.map(r=>r.name)),['甲']);
  assert.deepEqual(issues.map(i=>[i.row,i.reason]),[[4,'missing'],[5,'invalid']]);
  const res = await f.submit(groups[0],groups[0].rows[0]);
  assert.equal(res.status,200);
  assert.equal((await res.json()).ok.length,1);
  assert.deepEqual(f.writes.map(w=>[w['候选人'],w['面试日期']]),[['甲',today]]);
});

test('date aliases and month/day values resolve with a year in the same section',async()=>{
  const f = await fixture([heading('12月17日'),header.map(h=>h==='面试日期'?'日期':h),
    row('甲','2026年12月17日'),row('乙','12月17日'),row('丙','12/17')]);
  const {groups,issues} = await f.read();
  assert.deepEqual(groups.flatMap(g=>g.rows.map(r=>r.name)),['甲','乙','丙']);
  assert.deepEqual(issues,[]);
});

test('all rows conflicting is distinct from an empty sheet',async()=>{
  const f = await fixture([heading('12月17日'),header,row('甲','2026-12-18'),row('乙','2026-12-16')]);
  const {groups,issues} = await f.read();
  assert.deepEqual(groups,[]);
  assert.deepEqual(issues.map(i=>[i.row,i.reason]),[[3,'mismatch'],[4,'mismatch']]);
  assert.deepEqual(f.writes,[]);
});

test('feedback revalidates live dates even inside the schedule cache interval',async()=>{
  const matrix = [heading('12月17日'),header,row('甲'),row('乙')];
  const f = await fixture(matrix);
  const {groups:[g]} = await f.read();
  matrix[2][1]='2026-12-18';
  assert.equal((await f.submit(g,g.rows[0])).status,409);
  assert.deepEqual(f.writes,[]);
});

test('availability retains scheduled candidates and skips cancelled and unscheduled entries',async()=>{
  const f = await fixture([heading('12月17日'),header,row('甲'),row('乙',today,'10:00','取消'),row('丙',today,'')]);
  const {rows} = await f.read('/availability');
  assert.deepEqual(rows.map(r=>[r.name,r.rosterId]),[['甲','甲-id']]);
});

test('source row numbers remain absolute across scan pages and non-candidate rows',async()=>{
  const f = await fixture([...Array(1999).fill([]),heading('12月17日'),header,
    row('甲','2026.12.17'),[],row('小计',''),row('乙','2026.12.18')]);
  const {groups,issues} = await f.read();
  assert.deepEqual(groups.flatMap(g=>g.rows.map(r=>r.name)),['甲']);
  assert.deepEqual(issues.map(i=>i.row),[2005]);
});

test('feedback key for a valid candidate survives date display changes and a quarantined peer',async()=>{
  const f = await fixture([heading('12月17日'),header,row('甲')]);
  const g = await fixture([heading('12月17日'),header,row('乙','2026/12/18'),row('甲','2026/12/17')]);
  const original = (await f.read()).groups[0].rows[0].id;
  const updated = (await g.read()).groups[0].rows[0].id;
  assert.match(original,/^[a-f0-9]{64}$/);
  assert.equal(updated,original);
});

test('active times with conflicting dates prevent duplicate bookings until corrected',async()=>{
  const matrix=[heading('12月17日'),header,row('甲','2026-12-18'),row('乙','2026-12-18','13:00','取消')];
  const f=await fixture(matrix);
  assert.deepEqual((await f.read('/availability')).rows.map(r=>r.name),['甲']);
  assert.deepEqual((await f.read()).groups,[]);
  matrix[2][1]=today;
  assert.equal((await f.read('?refresh=1')).groups[0].rows[0].name,'甲');
  assert.deepEqual(f.writes,[]);
});

test('same session title twice is isolated without losing other dates',async()=>{
  const f=await fixture([heading('12月17日'),header,row('甲'),heading('12月17日'),header,row('乙'),
    heading('12月18日'),header,row('丙','2026-12-18')]);
  const {groups,issues}=await f.read();
  assert.deepEqual(groups.flatMap(g=>g.rows.map(r=>r.name)),['丙']);
  assert.deepEqual(issues.map(r=>r.reason),['duplicate','duplicate']);
});

test('an isolated cell under a name heading is not identified as a candidate or assigned the previous date',async()=>{
  const f=await fixture([heading('12月17日'),header,row('甲'),[],[],[],[null,null,null,'表尾文本']]);
  const {groups,issues:[issue]}=await f.read();
  assert.equal(groups[0].rows.length,1);
  assert.equal(issue.isolated,true);
  assert.equal(issue.name,'');
  assert.equal(issue.row,7);
  assert.equal(issue.layout.blankBefore,3);
  assert.deepEqual(issue.layout.filled,['D']);
  assert.equal(issue.layout.dateCol,'B');
  assert.equal(issue.layout.nameCol,'D');
  assert.equal((await f.read('/availability')).rows.length,1);
});

test('merged date cells are distinguished from isolated text and never inferred on submit',async()=>{
  const f=await fixture([heading('12月17日'),header,row('甲'),row('乙','')],[
    {start_row_index:2,end_row_index:4,start_column_index:1,end_column_index:2}
  ]);
  const {groups,issues:[issue]}=await f.read();
  assert.equal(groups[0].rows.length,1);
  assert.equal(issue.layout.dateMerge,true);
  assert.equal(issue.isolated,false);
  assert.equal(issue.name,'乙');
  assert.deepEqual(f.writes,[]);
});
