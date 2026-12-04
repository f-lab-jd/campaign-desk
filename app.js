'use strict';
const byId=id=>document.getElementById(id);
const section=byId('board'), viewer=byId('reader'), doc=byId('document');
const views={tasks:'내 할 일',receipts:'제출함',prepared:'제출 준비',calendar:'발표일',saved:'모아보기',all:'전체'};
const dateKinds={confirmed:'공식',expected:'예상',unknown:'미공시',rolling:'수시'};
let key, data, view='tasks', url, current, frame, request=0;
const historyStack=[];
let saved=new Set();
try {
  const previous=JSON.parse(localStorage.getItem('campaign-desk-saved')||'[]');
  if(Array.isArray(previous)) saved=new Set(previous);
} catch {}
function el(tag,txt,cls){const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e}
function button(text,fn,cls){const e=el('button',text,cls);e.type='button';e.addEventListener('click',fn);return e}
function link(text,u){if(!/^https:\/\//i.test(u||''))return document.createDocumentFragment();const a=el('a',text);a.href=u;a.target='_blank';a.rel='noopener noreferrer';return a}
function toKey(value){const s=value.trim().replace(/^.*#/,'');if(!/^[A-Za-z0-9_-]{43}$/.test(s))throw Error('invalid');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='),x=>x.charCodeAt(0))}
async function decrypt(name){const resp=await fetch('./data/'+name+'.bin',{cache:name==='index'?'no-store':'default',credentials:'omit',referrerPolicy:'no-referrer'});if(!resp.ok)throw Error('failed');const bytes=new Uint8Array(await resp.arrayBuffer());const zipped=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode(name)},key,bytes.slice(12));const stream=new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));return await new Response(stream).arrayBuffer()}
async function start(s){const gateError=byId('gate-error');gateError.textContent='열람 권한을 확인하고 있습니다.';try{key=await crypto.subtle.importKey('raw',toKey(s),'AES-GCM',false,['decrypt']);const raw=await decrypt('index');data=JSON.parse(new TextDecoder().decode(raw));byId('updated').textContent=data.updated;draw();byId('workspace').hidden=false;byId('gate').hidden=true;byId('key').value='';document.title='JD 캠페인 대시보드'}catch(err){gateError.textContent='개인 열람 링크와 인터넷 연결을 확인해 주세요.'}}
function outputButton(output){
  return button(output.label,()=>showFile(output.asset),'text-link');
}

function whenValue(text){
  const m=String(text||'').match(/(?:(20\d{2})\/)?(\d{1,2})[월/]\s*(\d{1,2})(?:일)?(?:\s+(\d{1,2}):(\d{2}))?/);
  if(!m) return Infinity;
  const displayedYear=Number(data.updated.slice(0,4));
  const displayedMonth=Number(data.updated.slice(5,7));
  const month=Number(m[2]);
  const year=m[1] || displayedYear+(displayedMonth-month>6?1:month-displayedMonth>6?-1:0);
  const pad=value=>String(value).padStart(2,'0');
  return Date.parse(year+'-'+pad(m[2])+'-'+pad(m[3])+'T'+pad(m[4]||23)+':'+pad(m[5]||59)+'+09:00');
}

function taskTime(r){
  const date=r.ownerTask?.date;
  if(date) return Date.parse(date.length===10 ? date+'T23:59:59+09:00' : date);
  return r.ownerTask ? Infinity : whenValue(r.deadline);
}

function isDue(r){return r.state==='jd' && taskTime(r)>=Date.now()}
function requiresSubmission(r){return r.state!=='history' && (r.inReview||r.outputs.length) && (!r.receipt||r.state!=='submitted')}

function rowsFor(tab){
  const rows=data.rows.filter(r=>({
    tasks:()=>isDue(r),
    receipts:()=>Boolean(r.receipt),
    prepared:()=>requiresSubmission(r) && (r.state!=='jd'||isDue(r)),
    calendar:()=>Boolean(r.announcement.display),
    saved:()=>saved.has(r.number),
    all:()=>true
  })[tab]());
  if(tab==='receipts') return rows.sort((a,b)=>Date.parse(b.receipt.date)-Date.parse(a.receipt.date));
  if(tab==='calendar') return rows.sort((a,b)=>whenValue(a.announcement.display)-whenValue(b.announcement.display));
  return rows.sort((a,b)=>taskTime(a)-taskTime(b));
}

function switchView(tab){
  view=tab;
  draw();
}

function draw(){
  const nav=byId('views');
  nav.replaceChildren();
  for(const [tab,title] of Object.entries(views)){
    const tabButton=button(title,()=>switchView(tab));
    if(tab===view) tabButton.setAttribute('aria-current','page');
    if(['tasks','receipts','saved'].includes(tab)) tabButton.append(el('small',rowsFor(tab).length,'nav-count'));
    tabButton.dataset.view=tab;
    nav.append(tabButton);
  }
  byId('view-title').textContent=views[view];
  byId('view-summary').textContent={
    tasks:'마감순 · 한국시간 · 본인 확인과 결정만',
    receipts:'접수증과 게시 기록 기준',
    prepared:'제출 전 문안, 영상과 원본',
    calendar:'주최 공지와 예상 일정 · 한국시간',
    saved:'이 브라우저에서 저장한 캠페인',
    all:'캠페인 상태와 다음 단계'
  }[view];
  byId('state-filter').hidden=!['all','saved'].includes(view);
  refreshRows();
}

function refreshRows(){
  const query=byId('search').value.toLowerCase().trim().replace(/^#/,'');
  const type=byId('types').value;
  const status=byId('status').value;
  const rows=rowsFor(view).filter(r=>{
    const content=[r.number,r.name,r.action,r.ownerTask?.text,r.receipt?.what,r.receipt?.result,r.reward,r.announcement.display].join(' ').toLowerCase();
    return (!query||content.includes(query)) && (type==='all'||r.kind===type)
      && (byId('state-filter').hidden||status==='all'||r.state===status);
  });
  byId('count').textContent=rows.length+'건';
  const entries=byId('entries');
  entries.replaceChildren(...rows.map(rowView));
  if(!rows.length) entries.append(el('p',view==='saved'&&!query?'별표를 누른 캠페인이 여기에 모입니다.':'조건에 맞는 캠페인이 없습니다.','empty'));
}

function star(r){
  const apply=b=>{
    const on=saved.has(r.number);
    b.textContent=on?'★':'☆';
    b.setAttribute('aria-label',r.name+' '+(on?'저장 해제':'저장'));
    b.setAttribute('aria-pressed',on);
  };
  const b=button('',()=>{
    if(saved.has(r.number)) saved.delete(r.number);
    else saved.add(r.number);
    try{localStorage.setItem('campaign-desk-saved',JSON.stringify([...saved]))}catch{}
    if(view==='saved'){draw();return}
    apply(b);
    const savedCount=byId('views').querySelector('[data-view=saved] small');
    if(savedCount) savedCount.textContent=saved.size;
  },'save');
  apply(b);
  return b;
}

function rowView(r){
  const isReceipt=view==='receipts';
  const isTask=view==='tasks';
  const isDate=view==='calendar';
  const isPrepared=view==='prepared';
  const receipt=r.receipt;
  const task=r.ownerTask;
  const item=el('article',null,'entry');
  item.id='item-'+r.number;
  const line=el('div',null,'entry-line');
  const content=el('div',null,'entry-main');
  const date=el('div',null,'entry-date');
  const title=isReceipt?receipt.what:r.name;
  let label=r.status;
  let next=task?.text||r.action;
  let dateText=task?.when||r.deadline;
  if(isReceipt){
    label=receipt.status||'접수 확인';
    dateText=receipt.when;
    next=receipt.result;
  }else if(isDate){
    label=dateKinds[r.announcement.kind]||'미공시';
    dateText=r.announcement.display;
    next=r.announcement.basis;
  }else if(isTask){
    label='본인 '+(task?.text.includes('Orca #')?'확인':'처리');
    if(!Number.isFinite(taskTime(r))) dateText=task?.when||'마감 확인 중';
  }else if(isPrepared){
    label=r.number===441?'2차 제출 준비':'제출 준비';
  }else if(r.state==='jd'&&!isDue(r)){
    label='마감 경과';
  }
  date.append(el('span',dateText));
  if(isTask&&taskTime(r)-Date.now()<=24*60*60*1000) date.classList.add('soon');
  content.append(el('span',label,'entry-status'),el('h2',title),el('p',next,'entry-note'));
  const quick=el('div',null,'links');
  if(isTask&&task?.url){
    quick.append(link(task.label,task.url));
    for(const [label,url] of Object.entries(task.extra||{})) quick.append(link(label,url));
  }else if(isReceipt){
    for(const [label,url] of Object.entries(receipt.links||{})) quick.append(link(label,url));
    if(receipt.asset) quick.append(outputButton({label:receipt.proof,asset:receipt.asset}));
  }else if(isDate){
    quick.append(link('발표 근거',r.announcement.url));
  }
  if(r.inReview&&!isReceipt&&!isDate) quick.append(button(isTask?'준비 자료':'제출 문안·파일',()=>showFile(data.review,'i'+r.number),'text-link'));
  if(quick.children.length) content.append(quick);
  line.append(date,content,star(r));
  item.append(line);
  const detail=el('details',null,'entry-more');
  detail.append(el('summary','세부 정보 · #'+r.number));
  const details=el('dl');
  for(const [label,text] of [['상품·상금',r.reward],['마감',r.deadline],['발표',r.announcement.display]]){
    if(text) details.append(el('dt',label),el('dd',text));
  }
  detail.append(details);
  const allLinks=el('div',null,'links');
  const seen=new Set([...quick.querySelectorAll('a')].map(a=>a.href));
  for(const [label,url] of [['공식 페이지',r.source],...Object.entries(r.links)]){
    if(url&&!seen.has(url)){
      seen.add(url);
      allLinks.append(link(label,url));
    }
  }
  for(const output of r.outputs) allLinks.append(outputButton(output));
  if(allLinks.children.length) detail.append(allLinks);
  item.append(detail);
  return item;
}
function clearReader(){if(url){URL.revokeObjectURL(url);url=null}doc.replaceChildren();frame=null;byId('download').hidden=true;byId('read-error').hidden=true}
function saveFile(){if(!url||!current)return;const a=el('a');a.href=url;a.download=data.files[current.id].name;document.body.append(a);a.click();a.remove()}
async function showFile(id,anchor='',stack=true){if(!data?.files[id])return;if(stack&&current)historyStack.push(current);const serial=++request;clearReader();current={id,anchor};const file=data.files[id];byId('reader-title').textContent=file.name;section.hidden=true;viewer.hidden=false;window.scrollTo(0,0);doc.append(el('p','자료를 여는 중입니다.','download-info'));
 try{const raw=await decrypt(id);if(serial!==request)return;const blob=new Blob([raw],{type:file.mime});url=URL.createObjectURL(blob);doc.replaceChildren();byId('download').hidden=false;
 if(file.mime==='text/html'){frame=el('iframe');frame.title=file.name;frame.setAttribute('sandbox','allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox');frame.referrerPolicy='no-referrer';frame.src=url+(anchor?'#'+encodeURIComponent(anchor):'');doc.append(frame)}
 else if(file.mime.startsWith('image/')){const im=el('img',null,'media');im.alt=file.name;im.src=url;doc.append(im)}
 else if(file.mime.startsWith('video/')){const video=el('video',null,'media');video.controls=true;video.playsInline=true;video.src=url;doc.append(video)}
 else if(file.mime==='application/pdf'){frame=el('iframe');frame.title=file.name;frame.src=url;doc.append(frame)}
 else if(file.mime.startsWith('text/')||file.mime==='application/json'){doc.append(el('pre',new TextDecoder().decode(raw)))}
 else{const div=el('div',null,'download-info');div.append(el('p',file.name+' · '+Math.ceil(raw.byteLength/1024).toLocaleString()+' KB'),button('다운로드',saveFile,'primary'));doc.append(div)}}
 catch(err){if(serial===request){doc.replaceChildren();byId('read-error').textContent='자료를 열지 못했습니다. 연결을 확인하고 다시 열어 주세요.';byId('read-error').hidden=false}}}
function closeReader(){request++;clearReader();current=null;historyStack.length=0;viewer.hidden=true;section.hidden=false}
byId('home').addEventListener('click',closeReader);byId('review').addEventListener('click',()=>showFile(data.review));byId('back').addEventListener('click',()=>{const prev=historyStack.pop();if(prev)showFile(prev.id,prev.anchor,false);else closeReader()});byId('download').addEventListener('click',saveFile);byId('search').addEventListener('input',refreshRows);for(const id of ['types','status'])byId(id).addEventListener('change',refreshRows);byId('moajumun').addEventListener('click',()=>showFile(data.review,'moajumun'));byId('unlock').addEventListener('submit',e=>{e.preventDefault();start(byId('key').value)});window.addEventListener('message',e=>{if(frame&&e.source===frame.contentWindow&&Object.prototype.hasOwnProperty.call(data.files,e.data?.openAsset))showFile(e.data.openAsset)});if(location.hash.length>1)start(location.hash.slice(1));
setInterval(()=>{if(data&&view==='tasks'&&!section.hidden)draw()},60000);
