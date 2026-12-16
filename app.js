'use strict';
{
const OWNER='tvslandry-spec',REPO='checklist-data',FILE='checklist.json';
const API='https://api.github.com/repos/'+OWNER+'/'+REPO+'/contents/'+FILE;
const KEYPAGE='https://github.com/settings/personal-access-tokens/new?name=Daily+checklist&description=Saves+my+checklist+to+'+REPO+'&target_name='+OWNER+'&expires_in=366&contents=write';
const DATA='checklist.data',TOKEN='checklist.key';
const $=id=>document.getElementById(id),GROUPS=['Body','Study','Content','Home'],ONCE='Do once',DAY=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const pad=n=>String(n).padStart(2,'0'),key=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const toDate=k=>{const[y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)},shift=(k,n)=>{const d=toDate(k);d.setDate(d.getDate()+n);return key(d)};
const el=(tag,props={},...kids)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(props))k in e&&typeof v!=='string'?e[k]=v:e.setAttribute(k==='className'?'class':k,v);e.append(...kids.filter(x=>x!=null));return e};
const icon=d=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const[k,v]of Object.entries({viewBox:'0 0 20 20',fill:'none',stroke:'currentColor','stroke-width':'2.6','aria-hidden':'true'}))s.setAttribute(k,v);const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',d);s.append(p);return s};
const read=k=>{try{return localStorage.getItem(k)}catch{return null}};

/* ---------- saved data ----------
   items: {id:{text,note,group,once,days,order,from,doneOn,archived,u}}   u = when it last changed
   days:  {"2026-12-16":{itemId:[1 or 0, when]}}
   Two copies merge by keeping whichever change is newer, one task at a time. */
const ISO=/^\d{4}-\d\d-\d\d$/,ID=/^[\w-]{1,60}$/,iso=v=>typeof v==='string'&&ISO.test(v)?v:null;
function clean(raw){
  if(!raw||typeof raw!=='object'||typeof raw.items!=='object'||!raw.items||typeof raw.days!=='object'||!raw.days)throw new Error('shape');
  const out={items:{},days:{}};
  for(const[id,i]of Object.entries(raw.items))if(ID.test(id)&&i&&typeof i==='object')out.items[id]={text:String(i.text??''),note:String(i.note??''),group:String(i.group||'Home'),once:!!i.once,
    days:Array.isArray(i.days)?i.days.filter(n=>Number.isInteger(n)&&n>=0&&n<7):[0,1,2,3,4,5,6],order:+i.order||0,from:iso(i.from)||'2026-01-01',doneOn:iso(i.doneOn),archived:iso(i.archived),u:+i.u||0};
  for(const[k,d]of Object.entries(raw.days))if(ISO.test(k)&&d&&typeof d==='object')for(const[id,v]of Object.entries(d))if(ID.test(id)&&Array.isArray(v))(out.days[k]??={})[id]=[v[0]?1:0,+v[1]||0];
  return out;
}
function merge(a,b){
  const out={items:{...a.items},days:{}};
  for(const[id,i]of Object.entries(b.items))if(!out.items[id]||i.u>out.items[id].u)out.items[id]=i;
  for(const k of new Set([...Object.keys(a.days),...Object.keys(b.days)])){const d=out.days[k]={...a.days[k]};for(const[id,v]of Object.entries(b.days[k]||{}))if(!d[id]||v[1]>d[id][1])d[id]=v}
  return out;
}
// the same content always gives the same text, with one task or day to a line
function text(s){
  const part=o=>'{\n'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+JSON.stringify(Object.fromEntries(Object.entries(o[k]).sort((x,y)=>x[0]<y[0]?-1:1)))).join(',\n')+'\n}';
  return '{"items":'+part(s.items)+',\n"days":'+part(s.days)+'}\n';
}
const stored=()=>{const t=read(DATA);if(!t)return{items:{},days:{}};try{return clean(JSON.parse(t))}catch{return{items:{},days:{}}}};
let S=stored(),last=0;
// always newer than the change it replaces, even if this device's clock is behind
const stamp=(was=0)=>last=Math.max(Date.now(),last+1,was+1);
function keep(){S=merge(S,stored());try{localStorage.setItem(DATA,text(S))}catch{toast('This browser isn’t letting the page save. Check that you’re not in a private tab.')}}
function changed(){keep();draw();soon(1500)}
const patch=(id,data)=>{S.items[id]={...S.items[id],...data,u:stamp(S.items[id]?.u)};changed()};

/* ---------- GitHub ---------- */
let token=read(TOKEN)||'',busy=false,again=false,timer=0,status=token?'wait':'off',lastSync=0,problem='';
const enc=s=>{let b='';for(const c of new TextEncoder().encode(s))b+=String.fromCharCode(c);return btoa(b)};
const dec=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
const call=(method,body)=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),20000);return fetch(API,{method,cache:'no-store',signal:c.signal,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},body:body&&JSON.stringify(body)}).finally(()=>clearTimeout(t))};
class Stop extends Error{constructor(m,off){super(m);this.off=off}}
function refuse(r,saving){
  if(r.status===401)throw new Stop('GitHub didn’t accept the key. It may be expired or only partly copied. Make a new one.',true);
  const limit=r.headers.get('x-ratelimit-remaining')==='0'||r.headers.get('retry-after');
  if(r.status===404||(r.status===403&&!limit))throw new Stop(saving?'This key can open your list but can’t save to it. Make a new one from the link, and leave Contents on Read and write.':'This key can’t open '+REPO+'. Make a new one and choose that repo under Only select repositories.',true);
  throw new Stop(r.status===403||r.status===429?'GitHub asked for a short break. Your changes are saved here and will sync soon.':'GitHub is having trouble. Your changes are saved here and will sync soon.');
}
function soon(ms){if(!token)return;clearTimeout(timer);timer=setTimeout(sync,ms)}
async function sync(){
  if(!token)return false;if(busy){again=true;return false}
  busy=true;again=false;clearTimeout(timer);const using=token;
  try{
    for(let tries=0;;tries++){
      const r=await call('GET');if(using!==token)return false;if(!r.ok)refuse(r,false);
      const j=await r.json();let there;try{there=clean(JSON.parse(dec(j.content)))}catch{throw new Stop('The list on GitHub can’t be read, so nothing was changed there. Ask Claude to look at '+FILE+'.')}
      if(using!==token)return false;
      S=merge(S,there);keep();draw();const mine=text(S);
      if(mine!==text(there)){
        const w=await call('PUT',{message:'Update checklist',content:enc(mine),sha:j.sha});
        if((w.status===409||w.status===422)&&tries<4){await new Promise(f=>setTimeout(f,300+Math.random()*700));continue}
        if(!w.ok)refuse(w,true);
        if(text(S)!==mine)again=true;
      }
      break;
    }
    lastSync=Date.now();problem='';setStatus('ok');return true;
  }catch(e){
    if(using!==token)return false;
    if(e instanceof Stop){problem=e.message;setStatus('bad');if(!e.off)soon(60000)}
    else{problem='No connection right now. Your changes are saved here and will sync when you’re back online.';setStatus('wait');soon(30000)}
    return false;
  }finally{busy=false;if(again)soon(1200)}
}
function setStatus(s){
  status=s;const b=$('sync');b.dataset.s=s;b.textContent=s==='off'?'Connect':s==='ok'?'Synced':s==='bad'?'Sync problem':problem?'Offline':'Syncing';
  $('s-text').textContent=problem||(s==='ok'?'Your list is saved to your private GitHub repo. Last synced at '+new Date(lastSync).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'.':'Syncing with GitHub.');
}
function openSync(){const on=!!token;$('keyform').hidden=on;$('status').hidden=!on;$('k-err').hidden=true;$('key').value='';$('toast').hidden=true;if(!$('gh').open)$('gh').showModal()}
$('mk').href=KEYPAGE;$('rn').textContent=REPO;$('sync').onclick=$('stateconnect').onclick=openSync;
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$('gh').close();
$('gh').onclose=()=>{$('key').value=''};
const kbad=m=>{$('k-err').textContent=m;$('k-err').hidden=false};
$('keyform').onsubmit=async e=>{
  e.preventDefault();const v=$('key').value.trim();
  if(!v)return kbad('Paste the key from GitHub first.');
  if(/^gh[a-z]_/.test(v))return kbad('That key opens more than this one repo. Use the link in step 1 to make one that doesn’t.');
  if(!/^github_pat_\w{20,}$/.test(v))return kbad('That doesn’t look like a whole key. It starts with github_pat_');
  const go=$('k-go');go.disabled=true;go.textContent='Connecting';$('k-err').hidden=true;token=v;problem='';
  const ok=await sync();go.disabled=false;go.textContent='Connect';
  if(!ok){const m=problem||'That didn’t connect. Try again.';clearTimeout(timer);token='';problem='';setStatus('off');return kbad(m)}
  try{localStorage.setItem(TOKEN,v)}catch{}
  navigator.storage?.persist?.().catch(()=>{});$('gh').close();draw();toast('Connected. Your list is synced.');
};
$('s-now').onclick=()=>{problem='';setStatus('wait');sync()};
$('s-off').onclick=()=>{token='';problem='';clearTimeout(timer);try{localStorage.removeItem(TOKEN)}catch{}setStatus('off');$('gh').close();draw();toast('Disconnected. Your list is still on this device.')};

/* ---------- the list ---------- */
let today=key(new Date()),view=today,sig='',editing=null,toastT=0;
const checked=(id,k)=>!!S.days[k]?.[id]?.[0],isDone=(it,k)=>it.once?it.doneOn===k:checked(it.id,k);
const shows=(it,k)=>{
  if(it.archived&&k>=it.archived)return false;
  if(it.once)return it.doneOn?it.doneOn===k:k===today&&it.from<=k;
  return checked(it.id,k)||(it.from<=k&&it.days.includes(toDate(k).getDay()));
};
const onDay=k=>Object.entries(S.items).map(([id,i])=>({...i,id})).filter(i=>shows(i,k)).sort((a,b)=>a.order-b.order||(a.id<b.id?-1:1));
// an open one-time task never counts against a day
const tally=k=>{const l=onDay(k).filter(i=>!i.once||isDone(i,k));return[l.filter(i=>isDone(i,k)).length,l.length]};
function toast(msg,undo){clearTimeout(toastT);const t=$('toast'),b=t.querySelector('button');t.querySelector('span').textContent=msg;b.hidden=!undo;b.onclick=()=>{t.hidden=true;undo&&undo()};t.hidden=false;toastT=setTimeout(()=>t.hidden=true,undo?8000:4500)}
function toggle(id){
  const it=S.items[id];if(!it)return;const on=!isDone({...it,id},view);
  if(it.once)return patch(id,{doneOn:on?view:null});
  const d=S.days[view]??={};d[id]=[on?1:0,stamp(d[id]?.[1])];changed();
}
function draw(){
  const d=toDate(view),list=onDay(view),[n,total]=tally(view),open=list.filter(i=>i.once&&!isDone(i,view)).length,pct=total?n/total:0,now=view===today;
  $('weekday').textContent=d.toLocaleDateString('en-US',{weekday:'long'});
  $('date').textContent=d.toLocaleDateString('en-US',{month:'long',day:'numeric'});
  $('next').disabled=now;$('back').hidden=now;
  $('plate').style.setProperty('--turn',Math.round(pct*360)+'deg');
  $('bar').firstElementChild.style.width=pct*100+'%';$('bar').setAttribute('aria-valuenow',Math.round(pct*100));
  $('say').textContent=!total?'':pct===1?'got it in':n?'keep going':now?'find time':'';
  $('num').textContent=n;$('of').textContent='of '+total+' done'+(open?', plus '+open+' to do once':'');
  $('add').hidden=!now;
  const s=view+JSON.stringify(list.map(i=>[i.id,i.text,i.note,i.group,i.once]));
  if(s!==sig){sig=s;
    const f=document.activeElement?.id,sec=[[ONCE,list.filter(i=>i.once)],...[...new Set([...GROUPS,...list.filter(i=>!i.once).map(i=>i.group)])].map(g=>[g,list.filter(i=>!i.once&&i.group===g)])].filter(x=>x[1].length);
    $('list').replaceChildren(...sec.map(([g,l])=>el('section',{},el('h2',{},g,g===ONCE&&now?el('small',{},'Stays here until it’s done'):null),
      el('ul',{},...l.map(i=>{
        const c=el('button',{type:'button',role:'checkbox',id:'c-'+i.id,className:'check'},el('span',{className:'box'},icon('m3 10.5 5 5 9-11')),el('span',{className:'t'},i.text,i.note?el('small',{},i.note):null));
        c.onclick=()=>toggle(i.id);
        const e=el('button',{type:'button',className:'ed',id:'p-'+i.id,'aria-label':'Edit '+(i.text||'task')},icon('M3 17l1-4L14 3l3 3L7 16l-4 1Z'));e.onclick=()=>openEdit(i.id);
        return el('li',{},c,e)})))));
    if(f&&/^[cp]-/.test(f)&&!document.querySelector('dialog[open]'))$(f)?.focus();
  }
  for(const i of list)$('c-'+i.id)?.setAttribute('aria-checked',String(isDone(i,view)));
  const fresh=!token&&!Object.keys(S.items).length;
  $('state').hidden=!!list.length;$('stateconnect').hidden=!fresh;
  $('statetext').textContent=fresh?'Connect to GitHub to load your list. Or add something below to start a new one on this device.':now?'Nothing on the list for today. Add something below.':'Nothing was on the list this day.';
  $('week').replaceChildren(...Array.from({length:7},(_,x)=>shift(today,x-6)).map(k=>{const[c,t]=tally(k),fill=el('i');fill.style.height=(t?c/t*100:0)+'%';
    const dd=toDate(k),b=el('button',{type:'button','aria-label':dd.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})+', '+c+' of '+t+' done'},el('span',{},fill),DAY[dd.getDay()]);
    if(k===view)b.setAttribute('aria-current','date');b.onclick=()=>{view=k;draw()};return b}));
  let run=0,k=today;const half=q=>{const[c,t]=tally(q);return t>0&&c/t>=.5};
  if(half(k))run++;for(k=shift(k,-1);half(k);k=shift(k,-1))run++;
  $('streak').textContent=(run>1?run+' days in a row. ':run===1?'Day 1 of a new streak. ':'')+'A day counts when you finish at least half.';
}

function fillDays(sel){$('e-days').replaceChildren(...[1,2,3,4,5,6,0].map(n=>{const i=el('input',{type:'checkbox',id:'d-'+n,value:String(n)});i.checked=sel.includes(n);return el('label',{},i,el('span',{},DAY[n]))}))}
const showRep=()=>{$('rep').hidden=$('r-once').checked};
function openEdit(id){
  const i=S.items[id];if(!i)return;editing=id;
  $('e-text').value=i.text;$('e-note').value=i.note;$('r-once').checked=i.once;$('r-days').checked=!i.once;fillDays(i.days);
  $('e-group').replaceChildren(...[...new Set([...GROUPS,i.group])].map(g=>el('option',{value:g},g)));$('e-group').value=i.group;
  $('e-err').hidden=true;$('toast').hidden=true;showRep();$('dlg').showModal();
}
const bad=m=>{$('e-err').textContent=m;$('e-err').hidden=false};
$('r-once').onchange=$('r-days').onchange=showRep;
$('e-cancel').onclick=()=>$('dlg').close();
$('dlg').onclose=()=>{const id=editing;editing=null;id&&$('p-'+id)?.focus()};
$('edit').onsubmit=e=>{e.preventDefault();
  const v={text:$('e-text').value.trim(),note:$('e-note').value.trim(),once:$('r-once').checked,days:[...$('e-days').querySelectorAll(':checked')].map(x=>+x.value),group:$('e-group').value};
  if(!v.text)return bad('Type what the task is.');if(!v.once&&!v.days.length)return bad('Pick at least one day.');
  const was={...S.items[editing],id:editing};
  if(v.once!==was.once){const done=isDone(was,view);if(v.once)v.doneOn=done?view:null;else{v.doneOn=null;if(done){const d=S.days[view]??={};d[editing]=[1,stamp(d[editing]?.[1])]}}}
  patch(editing,v);$('dlg').close()};
$('e-del').onclick=()=>{const id=editing,t=S.items[id].text;$('dlg').close();patch(id,{archived:today});toast('Deleted “'+(t.length>28?t.slice(0,27)+'…':t)+'”',()=>patch(id,{archived:null}))};
function move(dir){const a=S.items[editing],l=onDay(view).filter(i=>i.once===a.once&&(a.once||i.group===a.group)),x=l.findIndex(i=>i.id===editing),b=l[x+dir];if(!b)return bad(dir<0?'Already at the top.':'Already at the bottom.');
  patch(editing,{order:b.order===a.order?b.order+dir:b.order});patch(b.id,{order:a.order});bad('Moved '+(dir<0?'up.':'down.'))}
$('e-up').onclick=()=>move(-1);$('e-down').onclick=()=>move(1);
$('add').onsubmit=e=>{e.preventDefault();const t=$('new').value.trim();if(!t)return $('new').focus();
  const o=document.querySelector('[name=often]:checked').value,id='t'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  $('new').value='';patch(id,{text:t,note:'',group:'Home',once:o==='once',days:o==='week'?[1,2,3,4,5]:[0,1,2,3,4,5,6],order:Date.now(),from:today,doneOn:null,archived:null});
  toast(o==='once'?'Added.':'Added under Home. Tap the pencil to move it.')};
$('prev').onclick=()=>{view=shift(view,-1);draw()};$('next').onclick=()=>{if(view<today){view=shift(view,1);draw()}};$('back').onclick=()=>{view=today;draw()};

const roll=()=>{const k=key(new Date());if(k!==today){if(view===today)view=k;today=k;draw()}};
setInterval(roll,20000);
setInterval(()=>{if(!document.hidden&&status!=='bad')sync()},60000);
document.addEventListener('visibilitychange',()=>{roll();if(!document.hidden||Date.now()-last<3000)sync()});
addEventListener('online',()=>sync());
addEventListener('storage',e=>{if(e.key===DATA){S=merge(S,stored());draw()}if(e.key===TOKEN){token=read(TOKEN)||'';problem='';setStatus(token?'wait':'off');draw();sync()}});
setStatus(status);draw();sync();
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
