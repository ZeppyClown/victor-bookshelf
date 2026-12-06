// Playwright QA (agent SG). See README.md "Tests". Screenshots go to /tmp/st-SG-*.png.
const {createRequire}=require('module');const pw=createRequire('/Users/victorchua/.npm/_npx/e41f203b7505f1fb/node_modules/x.js')('playwright');
const {spawn}=require('child_process');
(async()=>{const b=await pw.chromium.launch();const c=await b.newContext({viewport:{width:1440,height:900}});const p=await c.newPage();const logs=[];let api=0;
p.on('console',m=>{if(['error','warning'].includes(m.type()))logs.push(m.text().slice(0,90))});p.on('request',r=>{if(r.url().includes(':8787'))api++;});
await p.goto('http://127.0.0.1:8090/index.html');await p.waitForTimeout(2000);
await p.fill('#task-new','Offline task');await p.press('#task-new','Enter');await p.waitForTimeout(500);
let s=await p.evaluate(()=>({mode:Study.api.mode,chip:document.querySelector('[data-ref=chipText]').textContent}));
console.log('dead server after 2 s:',JSON.stringify(s),'api requests',api,'console',logs.length,logs);
await p.waitForTimeout(30000);console.log('after 32 s: api requests',api,'console errors',logs.length);
const w=spawn('npx',['wrangler','dev','--port','8787','--persist-to','/tmp/st-SG-kv2','--var','DEV_TIME_SCALE:0.016666666666666666'],{cwd:'/Users/victorchua/Documents/book/study/worker',stdio:'ignore',detached:true});
let t0=Date.now();while(Date.now()-t0<60000){s=await p.evaluate(()=>Study.api.mode);if(s==='server')break;await p.waitForTimeout(1000);}
const st=await p.evaluate(()=>({mode:Study.api.mode,chip:document.querySelector('[data-ref=chipText]').textContent,tasks:Study.app.state.tasks.map(t=>t.title)}));
console.log('after server start (+'+Math.round((Date.now()-t0)/1000)+' s):',JSON.stringify(st),'api requests',api,'console errors',logs.length);
await p.screenshot({path:'/tmp/st-SG-reconnected.png'});
try{process.kill(-w.pid,'SIGTERM')}catch{};await b.close();})();
