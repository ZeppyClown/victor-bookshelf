// Playwright QA (agent SG). See README.md "Tests". Screenshots go to /tmp/st-SG-*.png.
const {createRequire}=require('module');const pw=createRequire('/Users/victorchua/.npm/_npx/e41f203b7505f1fb/node_modules/x.js')('playwright');
const URL0='file:///Users/victorchua/Documents/book/study/index.html';
const results=[];const rec=(name,ok,detail)=>{results.push({name,ok,detail});console.log((ok?'PASS ':'FAIL ')+name+' — '+detail);};
(async()=>{
const b=await pw.chromium.launch();
async function newPage(opts={}){const c=await b.newContext({viewport:opts.viewport||{width:1440,height:900},reducedMotion:opts.reduced?'reduce':'no-preference'});
 const p=await c.newPage();p.logs=[];p.ext=[];
 p.on('console',m=>{if(['error','warning'].includes(m.type()))p.logs.push(m.type()+': '+m.text())});p.on('pageerror',e=>p.logs.push('pageerror: '+e.message));
 p.on('request',r=>{if(!r.url().startsWith('file://')&&!r.url().startsWith('data:'))p.ext.push(r.url())});
 await p.clock.install({time:new Date('2026-12-07T01:00:00Z')});return {c,p};}
const st=p=>p.evaluate(()=>{const s=Study.app.state;return {phase:s.session.phase,breakMin:s.session.breakMin,longBreak:s.session.longBreak,today:s.today,totals:s.totals,tasks:s.tasks.length,cd:document.querySelector('[data-ref=countdown]').textContent,label:document.querySelector('[data-ref=phaseName]').textContent,chip:document.querySelector('[data-ref=chipText]').textContent}});
const ff=async(p,ms)=>{await p.clock.fastForward(ms);await p.waitForTimeout(350);};
const left=p=>p.evaluate(()=>Study.app.state.session.phaseEndsAt-Date.now());
const ffEnd=async(p,extra)=>{await ff(p,(await left(p))+extra);};
const shot=(p,n)=>p.screenshot({path:`/tmp/st-SG-${n}.png`});
const {c,p}=await newPage();
await p.goto(URL0);await p.waitForTimeout(1200);
let s=await st(p);rec('local: loads idle in local mode',s.phase==='idle'&&/local/i.test(s.chip),`${s.phase}, chip "${s.chip}", countdown ${s.cd}`);
for(const t of ['Read chapter 4: thermodynamics','Flashcards: 40 Spanish verbs','Problem set 3, questions 1–6']){await p.fill('#task-new',t);await p.press('#task-new','Enter');await p.waitForTimeout(300);}
s=await st(p);rec('local: add 3 tasks',s.tasks===3,`tasks=${s.tasks}`);await shot(p,'local-idle-tasks');
await p.click('label.preset:has(input[value="15"])');await p.click('[data-ref=startBtn]');await p.waitForTimeout(400);
s=await st(p);rec('local: start 15-min focus',s.phase==='focus'&&s.cd.startsWith('15:00')||s.cd.startsWith('14:5'),`${s.label} ${s.cd}`);
await ff(p,12900);await shot(p,'local-focus-13s');
{let max=0,seen=0,n=0;for(let i=0;i<90;i++){await p.clock.fastForward(2000);await p.waitForTimeout(70);const e=await p.evaluate(()=>Study.outpost.stats);n++;if(e.enemies>0)seen++;max=Math.max(max,e.enemies);}
 rec('local: enemies during focus (3 min sampled every 2 s)',seen/n>0.6&&max<=2,`on screen in ${seen}/${n} samples, max at once ${max}`);}
await ff(p,20000*3);await shot(p,'local-focus-73s');
// tick a task -> crate
await p.locator('[data-ref=openList] .tick').first().click();await p.waitForTimeout(1500);await ff(p,200);await shot(p,'local-crate-falling');await ff(p,1800);await p.waitForTimeout(300);
s=await st(p);rec('local: tick task during focus (+5 scrap, crate)',s.today.scrap===5&&s.today.tasksDone===1,`scrap=${s.today.scrap} tasksDone=${s.today.tasksDone}`);await shot(p,'local-crate');
// un-tick + re-tick
const tid=await p.locator('[data-ref=doneList] li.task').first().getAttribute('data-id');await p.locator(`li.task[data-id="${tid}"] .tick`).click();await p.waitForTimeout(1500);await p.locator(`li.task[data-id="${tid}"] .tick`).click();await p.waitForTimeout(1500);
s=await st(p);rec('local: un-tick/re-tick pays nothing',s.today.scrap===5&&s.today.tasksDone===1,`scrap=${s.today.scrap} tasksDone=${s.today.tasksDone}`);
// reload mid-focus
await ff(p,5*60000);const before=Math.round(await left(p)/1000);await p.reload();await p.waitForTimeout(1500);s=await st(p);const after=Math.round(await left(p)/1000);
rec('local: reload mid-focus keeps session/remaining',s.phase==='focus'&&Math.abs(after-before)<=3&&Math.abs(toS(s.cd)-after)<=2,`remaining before ${before}s, after ${after}s, countdown shows ${s.cd}`);await shot(p,'local-reload-focus');
function toS(x){const [m,sec]=x.split(':').map(Number);return m*60+sec;}
await ffEnd(p,500);s=await st(p);rec('local: focus -> break at 15:00',s.phase==='break'&&s.totals.sessions===1&&s.today.focusMin===15,`${s.label} ${s.cd}, sessions=${s.totals.sessions}, focusMin=${s.today.focusMin}, cleared=${s.today.cleared}, scrap=${s.today.scrap}`);
await ff(p,12000);await shot(p,'local-break');{const e=await p.evaluate(()=>Study.outpost.stats);rec('local: no enemies in break',e.enemies===0&&e.phase==='break',JSON.stringify(e));}
rec('local: break is 5 min',Math.abs((await left(p))-5*60000+12000)<2000,`left ${(await left(p))/1000}s 12s into break`);await ffEnd(p,500);s=await st(p);rec('local: break -> idle after 5 min',s.phase==='idle',`${s.label} ${s.cd}`);await ff(p,2000);await shot(p,'local-idle-after');
// abandon mid-focus
await p.click('[data-ref=startBtn]');await ff(p,7*60000+5000);await p.click('[data-ref=abandonBtn]');await p.waitForTimeout(300);await shot(p,'local-abandon-confirm');await p.click('[data-ref=stopBtn]');await p.waitForTimeout(600);
s=await st(p);rec('local: abandon mid-focus counts minutes',s.phase==='idle'&&s.today.abandoned===1&&s.today.focusMin===22,`abandoned=${s.today.abandoned} focusMin=${s.today.focusMin}`);await shot(p,'local-abandoned');
// sessions 2..4, 4th gets long break
for(let i=2;i<=4;i++){await p.click('[data-ref=startBtn]');await p.waitForTimeout(300);await ffEnd(p,600);s=await st(p);
 if(i<4){await p.click('[data-ref=skipBtn]');await p.waitForTimeout(400);}}
rec('local: 4th session gets 15-min long break',s.phase==='break'&&s.longBreak&&s.breakMin===15&&/^1[45]:/.test(s.cd),`sessions=${s.totals.sessions} breakMin=${s.breakMin} countdown ${s.cd}`);await shot(p,'local-longbreak');
{const {c:c2,p:p2}=await newPage();await p2.goto('file:///Users/victorchua/Documents/book/study/tests/C-desk.html?skew=90000');await p2.waitForTimeout(1000);await p2.click('[data-ref=startBtn]');await p2.waitForTimeout(400);await p2.clock.fastForward(11000);await p2.waitForTimeout(300);
 const e=await p2.evaluate(()=>({stats:Study.outpost.stats,offset:Study.outpost.offset}));rec('skew +90 s (C-desk fake server): enemies appear',e.stats.enemies>0&&Math.abs(e.offset-90000)<1000,`offset ${e.offset} ms, enemies ${e.stats.enemies}`);await p2.screenshot({path:'/tmp/st-SG-skew90.png'});await c2.close();}
rec('local: console clean',p.logs.length===0,p.logs.join(' | ')||'0 errors, 0 warnings');
rec('local: no network requests',p.ext.length===0,p.ext.join(' ')||'0 non-file requests');
await c.close();
// reduced motion + mobile
for(const [name,opt] of [['local-reduced',{reduced:true}],['local-390',{viewport:{width:390,height:844}}]]){const {c,p}=await newPage(opt);await p.goto(URL0);await p.waitForTimeout(1200);
 await p.fill('#task-new','Read');await p.press('#task-new','Enter');await p.click('[data-ref=startBtn]');await ff(p,13000);await p.waitForTimeout(3200);await shot(p,name);
 if(name==='local-390'){await p.screenshot({path:'/tmp/st-SG-local-390-full.png',fullPage:true});const ov=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);rec('local: 390x844 no horizontal overflow',ov<=0,`scrollWidth-innerWidth=${ov}`);}
 rec(name+': console clean',p.logs.length===0&&p.ext.length===0,(p.logs.concat(p.ext).join(' | '))||'clean');await c.close();}
require('fs').writeFileSync('/tmp/sg/qa-local.json',JSON.stringify(results,null,1));await b.close();})().catch(e=>{console.error(e);process.exit(1)});
