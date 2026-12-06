// Playwright QA (agent SG). See README.md "Tests". Screenshots go to /tmp/st-SG-*.png.
const {createRequire}=require('module');const pw=createRequire('/Users/victorchua/.npm/_npx/e41f203b7505f1fb/node_modules/x.js')('playwright');
const URL0='http://127.0.0.1:8090/index.html';
const results=[];const rec=(name,ok,detail)=>{results.push({name,ok,detail});console.log((ok?'PASS ':'FAIL ')+name+' — '+detail);};
(async()=>{
const b=await pw.chromium.launch();
async function newPage(opts={}){const c=await b.newContext({viewport:opts.viewport||{width:1440,height:900},reducedMotion:opts.reduced?'reduce':'no-preference'});
 const p=await c.newPage();p.logs=[];p.ext=[];
 p.on('console',m=>{if(['error','warning'].includes(m.type()))p.logs.push(m.type()+': '+m.text())});p.on('pageerror',e=>p.logs.push('pageerror: '+e.message));
 p.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:'))p.ext.push(r.url())});return {c,p};}
const st=p=>p.evaluate(()=>{const s=Study.app.state;return {mode:Study.api.mode,phase:s.session.phase,breakMin:s.session.breakMin,longBreak:s.session.longBreak,today:s.today,totals:s.totals,tasks:s.tasks.length,cd:document.querySelector('[data-ref=countdown]').textContent,chip:document.querySelector('[data-ref=chipText]').textContent}});
const left=p=>p.evaluate(()=>Study.app.state.session.phaseEndsAt-(Date.now()+Study.outpost.offset));
const untilPhase=async(p,ph,max=30000)=>{const t0=Date.now();while(Date.now()-t0<max){if((await st(p)).phase===ph)return Date.now()-t0;await p.waitForTimeout(250);}return -1;};
const shot=(p,n)=>p.screenshot({path:`/tmp/st-SG-${n}.png`});
const {c,p}=await newPage();
await p.goto(URL0);await p.waitForTimeout(1500);
let s=await st(p);rec('server: loads in server mode',s.mode==='server'&&/server/i.test(s.chip),`mode ${s.mode}, chip "${s.chip}"`);
for(const t of ['Read chapter 4: thermodynamics','Flashcards: 40 Spanish verbs','Problem set 3, questions 1–6']){await p.fill('#task-new',t);await p.press('#task-new','Enter');await p.waitForTimeout(400);}
s=await st(p);rec('server: add 3 tasks',s.tasks===3,`tasks=${s.tasks}`);
await p.click('[data-ref=startBtn]');await p.waitForTimeout(600);s=await st(p);
rec('server: start 15-min focus (15 s at DEV_TIME_SCALE)',s.phase==='focus',`countdown ${s.cd}, left ${(await left(p))}ms`);
await p.waitForTimeout(4000);const before=await left(p);await p.reload();await p.waitForTimeout(1200);const after=await left(p);s=await st(p);
rec('server: reload mid-focus',s.phase==='focus'&&Math.abs((before-after)-1200)<900,`left before ${before}ms, after reload ${after}ms (1.2 s apart), countdown ${s.cd}`);
await p.waitForTimeout(Math.max(0,9000-((15000-after)))); // ~ 10.5 s into focus
const tid=await p.locator('[data-ref=openList] li.task').first().getAttribute('data-id');await p.locator(`li.task[data-id="${tid}"] .tick`).click();await p.waitForTimeout(700);await shot(p,'server-focus-crate');
let e=await p.evaluate(()=>Study.outpost.stats);rec('server: enemy on screen in focus',e.enemies>0,`enemies ${e.enemies}, phase ${e.phase}`);
await p.waitForTimeout(1500);s=await st(p);rec('server: tick task -> +5 scrap',s.today.scrap===5&&s.today.tasksDone===1,`scrap ${s.today.scrap}, tasksDone ${s.today.tasksDone}`);
await p.locator(`li.task[data-id="${tid}"] .tick`).click();await p.waitForTimeout(1500);await p.locator(`li.task[data-id="${tid}"] .tick`).click();await p.waitForTimeout(1500);
s=await st(p);rec('server: un-tick/re-tick pays nothing',s.today.scrap===5&&s.today.tasksDone===1,`scrap ${s.today.scrap}, tasksDone ${s.today.tasksDone}`);
let t=await untilPhase(p,'break');s=await st(p);rec('server: focus -> break',t>=0&&s.today.sessions===1&&s.today.focusMin===15,`sessions ${s.today.sessions}, focusMin ${s.today.focusMin}, cleared ${s.today.cleared}, scrap ${s.today.scrap}`);
await p.waitForTimeout(2200);await shot(p,'server-break');e=await p.evaluate(()=>Study.outpost.stats);rec('server: no enemies in break',e.enemies===0,JSON.stringify(e));
t=await untilPhase(p,'idle');rec('server: break -> idle',t>=0,`idle after ${t} ms more`);await p.waitForTimeout(1200);await shot(p,'server-idle');
await p.click('[data-ref=startBtn]');await p.waitForTimeout(6500);await p.click('[data-ref=abandonBtn]');await p.waitForTimeout(300);await p.click('[data-ref=stopBtn]');await p.waitForTimeout(800);
s=await st(p);rec('server: abandon mid-focus',s.phase==='idle'&&s.today.abandoned===1&&s.today.focusMin===21,`abandoned ${s.today.abandoned}, focusMin ${s.today.focusMin}`);await shot(p,'server-abandoned');
for(let i=2;i<=4;i++){await p.click('[data-ref=startBtn]');await p.waitForTimeout(400);await untilPhase(p,'break');s=await st(p);if(i<4){await p.click('[data-ref=skipBtn]');await p.waitForTimeout(700);}}
await p.waitForTimeout(500);s=await st(p);rec('server: 4th session -> 15-min long break',s.longBreak&&s.breakMin===15&&s.totals.sessions===4,`sessions ${s.totals.sessions}, breakMin ${s.breakMin}, countdown ${s.cd}`);await shot(p,'server-longbreak');
rec('server: console clean',p.logs.length===0,p.logs.join(' | ')||'0 errors, 0 warnings');
rec('server: only local requests',p.ext.length===0,p.ext.join(' ')||'all requests to 127.0.0.1 (page + API)');
await c.close();
for(const [name,opt] of [['server-reduced',{reduced:true}],['server-390',{viewport:{width:390,height:844}}]]){const {c,p}=await newPage(opt);await p.goto(URL0);await p.waitForTimeout(1200);await untilPhase(p,'idle',30000);
 await p.click('[data-ref=startBtn]');await p.waitForTimeout(name==='server-reduced'?10000:9000);await shot(p,name);if(name==='server-390')await p.screenshot({path:'/tmp/st-SG-server-390-full.png',fullPage:true});
 await p.click('[data-ref=abandonBtn]');await p.waitForTimeout(300);await p.click('[data-ref=stopBtn]');await p.waitForTimeout(500);
 rec(name+': console clean, local requests only',p.logs.length===0&&p.ext.length===0,(p.logs.concat(p.ext).join(' | '))||'clean');await c.close();}
require('fs').writeFileSync('/tmp/sg/qa-server.json',JSON.stringify(results,null,1));await b.close();})().catch(e=>{console.error(e);process.exit(1)});
