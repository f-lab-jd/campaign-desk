'use strict';
const byId=id=>document.getElementById(id);
const section=byId('board'), viewer=byId('reader'), doc=byId('document');
const states={all:'전체',working:'진행 중',jd:'JD 확인',waiting:'일정 대기',submitted:'접수·예약 확인',history:'완료 이력'};
const types={all:'전체',build:'제작형',light:'참여형'};
const dateKinds={confirmed:'공식 발표일',expected:'예상 발표일',unknown:'날짜 미공시',rolling:'수시 발표'};
let key, data, state='all', type='all', url, current, frame, request=0;
const historyStack=[];
function el(tag,txt,cls){const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e}
function button(text,fn,cls){const e=el('button',text,cls);e.type='button';e.addEventListener('click',fn);return e}
function link(text,u){if(!/^https:\/\//i.test(u||''))return document.createDocumentFragment();const a=el('a',text);a.href=u;a.target='_blank';a.rel='noopener noreferrer';return a}
function toKey(value){const s=value.trim().replace(/^.*#/,'');if(!/^[A-Za-z0-9_-]{43}$/.test(s))throw Error('invalid');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='),x=>x.charCodeAt(0))}
async function decrypt(name){const resp=await fetch('./data/'+name+'.bin',{cache:name==='index'?'no-store':'default',credentials:'omit',referrerPolicy:'no-referrer'});if(!resp.ok)throw Error('failed');const bytes=new Uint8Array(await resp.arrayBuffer());const zipped=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode(name)},key,bytes.slice(12));const stream=new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));return await new Response(stream).arrayBuffer()}
async function start(s){const gateError=byId('gate-error');gateError.textContent='열람 권한을 확인하고 있습니다.';try{key=await crypto.subtle.importKey('raw',toKey(s),'AES-GCM',false,['decrypt']);const raw=await decrypt('index');data=JSON.parse(new TextDecoder().decode(raw));byId('updated').textContent=data.updated;draw();byId('workspace').hidden=false;byId('gate').hidden=true;byId('key').value='';document.title='JD 캠페인 대시보드'}catch(err){gateError.textContent='개인 열람 링크와 인터넷 연결을 확인해 주세요.'}}
function setState(x){state=x;draw()}
function focusRow(number){state='all';type='all';byId('search').value='';draw();const e=byId('item-'+number);if(e){e.open=true;e.scrollIntoView({block:'start',behavior:'smooth'})}}
function outputButton(o){return button(o.label,()=>showFile(o.asset),'text-link')}
function draw(){if(state!=='all'&&!(state in states))state='all';const stat=byId('stats');stat.replaceChildren();for(const [code,title] of Object.entries(states)){const b=button('',()=>setState(code));b.setAttribute('aria-pressed',String(state===code));b.append(el('b',data.rows.filter(r=>code==='all'||r.state===code).length),el('span',title));stat.append(b)}
 const filters=byId('types');filters.replaceChildren();for(const [code,title] of Object.entries(types)){const b=button(title,()=>{type=code;draw()});b.setAttribute('aria-pressed',String(type===code));filters.append(b)}
 const query=byId('search').value.trim().toLowerCase();const match=data.rows.filter(r=>(state==='all'||state===r.state)&&(type==='all'||type===r.kind)&&[r.number,r.name,r.reward,r.action,r.announcement.display].join(' ').toLowerCase().includes(query));byId('count').textContent=match.length+'건';
 const entries=byId('entries');entries.replaceChildren();for(const r of match)entries.append(rowView(r));if(!match.length)entries.append(el('p','해당하는 캠페인이 없습니다.','empty'));
 const dates=byId('dates');dates.replaceChildren();const known=data.rows.filter(r=>r.announcement.kind==='expected'||r.announcement.kind==='confirmed').sort((a,b)=>dateOrder(a.announcement.display)-dateOrder(b.announcement.display));byId('date-note').textContent='공식·예상 일정 '+known.length+'건';
 for(const r of known){const div=el('div',null,'ds');div.append(el('strong',r.announcement.display),button(r.name,()=>focusRow(r.number)),el('span',dateKinds[r.announcement.kind],'kind'));dates.append(div)}
 if(!known.length)dates.append(el('p','공식 발표일을 확인 중입니다.','muted'));
 const shelf=byId('artifacts');shelf.replaceChildren();for(const r of data.rows.filter(x=>x.outputs.length)){const block=el('div',null,'artifact');block.append(el('h3',r.name));for(const o of r.outputs)block.append(outputButton(o));shelf.append(block)}}
function dateOrder(text){const a=text.replace(/(?:19|20)\d{2}\//g,'').match(/(\d{1,2})\s*[월/]\s*(\d{1,2})/);if(!a)return 9999;return (Number(a[1])+(Number(a[1])<6?12:0))*32+Number(a[2])}
function metadata(label,text){const e=el('span',null,'key-meta');e.append(el('b',label),document.createTextNode(text));return e}
function rowView(r){const e=el('details',null,'entry');e.id='item-'+r.number;const summary=el('summary');summary.append(el('span',r.status,'state '+r.state),el('h3',r.name),metadata('마감·일정',r.deadline),metadata(dateKinds[r.announcement.kind]||'발표',r.announcement.display));e.append(summary);
 const details=el('div',null,'rowbody');for(const [label,txt] of [['상품·상금',r.reward],['다음 할 일',r.action],['발표 근거',r.announcement.basis]]){const p=el('p');p.append(el('strong',label),document.createTextNode(txt||'확인 중'));details.append(p)}
 const links=el('div',null,'links');const seen=new Set();function add(t,u){if(u&&!seen.has(u)){links.append(link(t,u));seen.add(u)}}add('발표 안내',r.announcement.url);add('공식 페이지',r.source);for(const a of Object.entries(r.links))add(...a);if(r.inReview)links.append(button('제출 내용',()=>showFile(data.review,'i'+r.number),'text-link'));for(const o of r.outputs)links.append(outputButton(o));details.append(links);e.append(details);return e}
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
byId('home').addEventListener('click',closeReader);byId('review').addEventListener('click',()=>showFile(data.review));byId('back').addEventListener('click',()=>{const prev=historyStack.pop();if(prev)showFile(prev.id,prev.anchor,false);else closeReader()});byId('download').addEventListener('click',saveFile);byId('search').addEventListener('input',draw);byId('unlock').addEventListener('submit',e=>{e.preventDefault();start(byId('key').value)});window.addEventListener('message',e=>{if(frame&&e.source===frame.contentWindow&&Object.prototype.hasOwnProperty.call(data.files,e.data?.openAsset))showFile(e.data.openAsset)});if(location.hash.length>1)start(location.hash.slice(1));
