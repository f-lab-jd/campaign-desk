'use strict';
/* Campaign dashboard (Toss-style). Renders {version, updated, summary, campaigns}.
   Hosted: decrypts ./data/index.bin (AES-256-GCM, iv=first 12 bytes, additionalData=name, gzip inside).
   Preview: if window.CAMPAIGN_DATA exists, renders it directly without the gate. */
(function(){
const $=id=>document.getElementById(id);
const DAY=864e5;
const ORDER=['ready','submitted','won','failed','dropped'];
const G={
  won:{badge:'당첨',title:'받은 보상',hint:'실제로 받은 것만',seg:'#1DB46E',icon:'check'},
  submitted:{badge:'심사 대기',title:'결과 기다리는 중',hint:'발표가 가까운 순',seg:'#3182F6',icon:'clock'},
  ready:{badge:'제출 준비',title:'제출 준비 중',hint:'최종 제출 마감 전',seg:'#F5A524',icon:'send'},
  failed:{badge:'떨어짐',title:'떨어진 것',hint:'탈락·미당첨·기한 경과',seg:'#F04452',icon:'x'},
  dropped:{badge:'접음',title:'내지 않았거나 접은 것',hint:'미제출·자격 불가·전략 중단',seg:'#C9CDD2',icon:'minus'}
};
const TABS=[
  {id:'all',label:'전체'},
  {id:'build',label:'해커톤·제작'},
  {id:'soon',label:'곧 발표'},
  {id:'won',label:'당첨'},
  {id:'failed',label:'떨어진 것'},
  {id:'dropped',label:'미제출·중단'},
  {id:'light',label:'라이트·소셜'}
];
const ICONS={
  check:'<path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  clock:'<circle cx="12" cy="12" r="8.2" stroke="currentColor" stroke-width="2.2" fill="none"/><path d="M12 7.6V12l3 2" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/>',
  send:'<path d="M12 18.5V6M6.5 11.5L12 6l5.5 5.5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  x:'<path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  minus:'<path d="M6.5 12h11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  chev:'<path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  out:'<path d="M9 5h10v10M19 5L8 16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  search:'<circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M16 16l4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  logo:'<path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
};
const WD=['일','월','화','수','목','금','토'];

let data, list=[], tab='all', kind='all', query='', openId=null;

function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function svg(name,size){
  const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
  s.setAttribute('viewBox','0 0 24 24');s.setAttribute('width',size||20);s.setAttribute('height',size||20);
  s.setAttribute('aria-hidden','true');s.innerHTML=ICONS[name];return s;
}
function btn(cls,txt,fn){const b=el('button',cls,txt);b.type='button';if(fn)b.addEventListener('click',fn);return b}

/* ---------- dates (KST) ---------- */
function todayNum(){return Math.floor((Date.now()+9*3600e3)/DAY)}
function parseWhen(s){
  s=String(s||'');
  let m=s.match(/(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2}))?/);
  if(m){const y=+m[1],mo=+m[2],d=+m[3];return {num:Date.UTC(y,mo-1,d)/DAY,mo,d,time:m[4]?m[4].padStart(2,'0')+':'+m[5]:'',approx:false}}
  m=s.match(/(\d{4})-(\d{2})(?!-\d)\s*(초|상순|중순|하순|말)?/);
  if(m){const y=+m[1],mo=+m[2],part=m[3]||'';const d={'초':5,'상순':5,'중순':15,'하순':25,'말':28}[part]||15;
    return {num:Date.UTC(y,mo-1,d)/DAY,mo,d,time:'',approx:true,label:mo+'월'+(part?' '+part:'')}}
  return null;
}
function md(w){return w.approx?w.label:w.mo+'/'+w.d}
function weekday(w){return WD[new Date(w.num*DAY).getUTCDay()]}
/* the date that matters next for a campaign: deadline for ready, announcement for submitted */
function nextEvent(c){
  if(c.group==='ready'){const w=parseWhen(c.deadline);return w?{w,type:'마감'}:null}
  if(c.group==='submitted'){const w=parseWhen(c.announcement);return w?{w,type:'발표'}:null}
  return null;
}
function dday(ev){
  if(!ev)return null;
  const diff=ev.w.num-todayNum();
  if(ev.w.approx)return {text:(ev.type==='마감'?'마감 ':'')+ev.w.label,cls:'',diff};
  if(diff===0)return {text:ev.type==='마감'?'오늘 마감':'오늘 발표',cls:'today',diff};
  if(diff<0)return {text:ev.type+' 확인',cls:'',diff};
  return {text:(ev.type==='마감'?'마감 ':'')+'D-'+diff,cls:ev.type==='마감'?'ready':diff<=4?'soon':'',diff};
}

/* ---------- data ---------- */
function shortName(c){return c.kind==='build'?c.project:c.name}
function inTab(c,t){
  switch(t){
    case 'all':return true;
    case 'build':return c.kind==='build'&&(c.group==='submitted'||c.group==='ready');
    case 'light':return c.kind==='light'&&c.group==='submitted';
    case 'soon':{const ev=nextEvent(c);return !!ev&&ev.w.num>=todayNum()}
    default:return c.group===t;
  }
}
function matches(c){
  if(kind!=='all'&&c.kind!==kind)return false;
  if(!query)return true;
  const hay=[c.id,c.name,c.project,c.platform,c.reward,c.payout,c.summary,c.failReason,c.lesson,c.badge,c.announcement].join(' ').toLowerCase();
  return query.split(/\s+/).every(q=>hay.includes(q.replace(/^#/,'')));
}
function sortKey(c){const ev=nextEvent(c);return ev?ev.w.num:Infinity}
function count(g){return list.filter(c=>c.group===g).length}

/* ---------- hero ---------- */
function drawHero(){
  const host=$('hero');host.replaceChildren();
  const n={won:count('won'),submitted:count('submitted'),ready:count('ready'),failed:count('failed'),dropped:count('dropped')};
  const total=list.length;
  host.append(el('p','hero-eyebrow','캠페인 '+total+'건 중'));
  const h=el('h1');
  h.append('결과를 기다리는 캠페인이 ',Object.assign(el('b','num'),{textContent:n.submitted+'건'}),'이에요');
  host.append(h);

  const dist=el('div','dist');
  const bar=el('div','dist-bar');bar.setAttribute('role','img');
  bar.setAttribute('aria-label',ORDER.map(g=>G[g].badge+' '+n[g]+'건').join(', '));
  const legend=el('div','dist-legend');
  for(const g of ['won','submitted','ready','failed','dropped']){
    if(!n[g])continue;
    const s=el('span');s.style.flex=n[g]+' 1 0';s.style.background=G[g].seg;bar.append(s);
    const l=el('span');const dot=el('i');dot.style.background=G[g].seg;
    l.append(dot,G[g].badge+' ',Object.assign(el('b','num'),{textContent:n[g]}));legend.append(l);
  }
  dist.append(bar,legend);host.append(dist);

  const kp=el('div','kpis');
  const tiles=[
    ['k-sub','심사 대기',n.submitted,()=>jump('all','submitted')],
    ['k-ready','제출 준비',n.ready,()=>jump('all','ready')],
    ['k-won','실제 수령',n.won,()=>jump('won')],
    ['k-out','떨어지거나 접음',n.failed+n.dropped,()=>jump('all','failed')]
  ];
  for(const [cls,label,val,fn] of tiles){
    const b=btn('kpi '+cls,null,fn);
    const st=el('strong','num');st.append(String(val),el('em',null,'건'));
    b.append(el('small',null,label),st);kp.append(b);
  }
  host.append(kp);

  const won=list.filter(c=>c.group==='won');
  if(won.length){
    const c=won[0];
    const p=btn('payout',null,()=>openRow(c.id,'won'));
    const ic=el('span','ic');ic.append(svg('check',18));
    const t=el('p');t.append(el('b',null,c.payout||c.reward),c.name+(won.length>1?' 외 '+(won.length-1)+'건':''));
    p.append(ic,t);host.append(p);
  }
}

/* ---------- timeline ---------- */
function drawTimeline(){
  const host=$('timeline');host.replaceChildren();
  const today=todayNum();
  const by=new Map();
  for(const c of list){
    const ev=nextEvent(c);if(!ev||ev.w.num<today)continue;
    const k=ev.w.approx?'~'+ev.w.label:String(ev.w.num);
    if(!by.has(k))by.set(k,{w:ev.w,items:[]});
    by.get(k).items.push({c,type:ev.type});
  }
  const nodes=[...by.values()].sort((a,b)=>a.w.num-b.w.num||(a.w.approx?1:-1));
  const head=el('div','tl-head');
  head.append(el('h2',null,'다가오는 발표'),el('span',null,nodes.length?'날짜를 누르면 캠페인이 열려요':''));
  host.append(head);
  if(!nodes.length){host.append(el('p','tl-head','예정된 발표가 없어요'));return}
  const track=el('div','tl-track');
  for(const nd of nodes){
    const diff=nd.w.num-today;
    const node=el('div','tl-node'+(diff===0&&!nd.w.approx?' is-today':diff<=4&&!nd.w.approx?' is-soon':''));
    node.append(el('span','tl-dot'));
    const d=el('div','tl-date num');
    d.append(md(nd.w)+(nd.w.approx?'':' '+weekday(nd.w)));
    const chip=el('span','chip '+(nd.w.approx?'':diff===0?'today':diff<=4?'soon':''),nd.w.approx?'예정':diff===0?'오늘':'D-'+diff);
    d.append(chip);node.append(d);
    const ul=el('ul','tl-list');
    nd.items.sort((a,b)=>(a.c.kind==='build'?0:1)-(b.c.kind==='build'?0:1));
    const shown=nd.items.slice(0,3);
    for(const it of shown){
      const li=el('li');
      const b=btn('',null,()=>openRow(it.c.id,'soon'));
      b.title=it.c.name;
      if(it.type==='마감')b.append(el('span','tl-kind','마감'));
      b.append(shortName(it.c));li.append(b);ul.append(li);
    }
    node.append(ul);
    if(nd.items.length>3)node.append(el('div','tl-more','외 '+(nd.items.length-3)+'건'));
    track.append(node);
  }
  host.append(track);
}

/* ---------- tabs ---------- */
function drawTabs(){
  const host=$('tabs');host.replaceChildren();
  for(const t of TABS){
    const n=list.filter(c=>inTab(c,t.id)&&(kind==='all'||c.kind===kind)).length;
    const b=btn('tab t-'+t.id,null,()=>{tab=t.id;openId=null;render(true)});
    b.setAttribute('aria-pressed',String(tab===t.id));
    b.append(t.label,el('small','num',String(n)));
    host.append(b);
  }
  const cur=host.querySelector('[aria-pressed=true]');
  if(cur){const l=cur.offsetLeft-host.offsetLeft, r=l+cur.offsetWidth;if(l<host.scrollLeft||r>host.scrollLeft+host.clientWidth)host.scrollLeft=l-16}
  for(const b of $('kind').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
}

/* ---------- list ---------- */
function row(c){
  const art=el('article','row g-'+c.group);art.id='c-'+c.id;
  const head=btn('row-head',null,()=>toggle(c.id));
  head.setAttribute('aria-expanded','false');head.setAttribute('aria-controls','d-'+c.id);
  const ic=el('span','ic');ic.append(svg(G[c.group].icon,20));
  const main=el('span');
  const top=el('span','row-top');
  top.append(el('span','badge',G[c.group].badge),el('span',null,(c.kind==='build'?'제작형':'라이트')+' · '+c.platform));
  main.append(top,el('span','row-name',c.name));
  const sub=el('span','row-sub');
  sub.append(c.project+' · ',el('b',null,c.reward));
  main.append(sub);
  const side=el('span','row-side');
  const ev=nextEvent(c),dd=dday(ev);
  if(dd&&(c.group==='submitted'||c.group==='ready')){
    if(!ev.w.approx){const t=tab==='soon'?ev.w.time:md(ev.w)+' '+weekday(ev.w)+(ev.w.time?' '+ev.w.time:'');if(t)side.append(el('span','when num',t))}
    side.append(el('span','chip num '+dd.cls,dd.text));
  }else if(c.group==='submitted'){
    side.append(el('span','chip','미공시'));
  }else if(c.group==='won'){
    side.append(el('span','chip','수령 완료'));
  }
  const chev=el('span','chev');chev.append(svg('chev',18));side.append(chev);
  head.append(ic,main,side);
  art.append(head);

  if(c.failReason&&(c.group==='failed'||c.group==='dropped')){
    const n=el('div','note n-'+c.group);
    n.append(el('b',null,c.group==='failed'?'떨어진 이유':'접은 이유'),c.failReason);
    if(c.lesson){const l=el('div','lesson');l.append(el('b',null,'다음엔'),c.lesson);n.append(l)}
    art.append(n);
  }

  const det=el('div','detail');det.id='d-'+c.id;det.inert=true;
  const inn=el('div','detail-in'),body=el('div','detail-body');
  if(c.summary)body.append(el('p',null,c.summary));
  const facts=el('dl','facts');
  const rows=[['상태',c.badge],['받은 보상',c.payout],['상금 규모',c.reward],['제출일',c.submittedAt],['마감',c.deadline],['발표',c.announcement]];
  for(const [k,v] of rows){if(!v)continue;const f=el('div','fact');f.append(el('dt',null,k),el('dd','num',v));facts.append(f)}
  body.append(facts);
  const links=(c.links||[]).filter(l=>/^https:\/\//i.test(l.url||''));
  if(links.length){
    const box=el('div','links');
    for(const l of links){const a=el('a','lnk',l.label);a.href=l.url;a.target='_blank';a.rel='noopener noreferrer';a.append(svg('out',14));box.append(a)}
    body.append(box);
  }else body.append(el('p','no-links','연결된 링크가 없어요'));
  inn.append(body);det.append(inn);art.append(det);
  return art;
}
function group(title,items,hint,gid){
  const card=el('section','card group');if(gid)card.dataset.group=gid;
  const h=el('div','group-head');
  h.append(el('h2','sec-title',title),el('span','count num',String(items.length)));
  if(hint)h.append(el('p',null,hint));
  card.append(h);
  for(const c of items)card.append(row(c));
  return card;
}
function drawList(){
  const host=$('list');host.replaceChildren();
  const items=list.filter(c=>inTab(c,tab)&&matches(c));
  if(!items.length){
    const e=el('div','card empty');
    e.append(el('p',null,query?'"'+query+'"에 맞는 캠페인이 없어요':'이 조건에 맞는 캠페인이 없어요'));
    e.append(btn('',query?'검색어 지우기':'전체 보기',()=>{query='';$('q').value='';kind='all';tab='all';render(true)}));
    host.append(e);return;
  }
  if(tab==='soon'){
    const by=new Map();
    for(const c of items.sort((a,b)=>sortKey(a)-sortKey(b))){
      const ev=nextEvent(c);const k=ev.w.approx?'~'+ev.w.label:ev.w.num;
      if(!by.has(k))by.set(k,{w:ev.w,items:[]});by.get(k).items.push(c);
    }
    for(const {w,items:its} of by.values()){
      const diff=w.num-todayNum();
      const title=w.approx?w.label+' 예정':w.mo+'월 '+w.d+'일 '+weekday(w)+'요일';
      host.append(group(title,its,w.approx?'':diff===0?'오늘':'D-'+diff));
    }
    return;
  }
  for(const g of ORDER){
    const its=items.filter(c=>c.group===g);if(!its.length)continue;
    if(g==='submitted'||g==='ready')its.sort((a,b)=>sortKey(a)-sortKey(b));
    host.append(group(G[g].title,its,G[g].hint,g));
  }
}
function toggle(id){
  const art=$('c-'+id);if(!art)return;
  const on=!art.classList.contains('open');
  if(openId!=null&&openId!==id)setOpen(openId,false);
  setOpen(id,on);openId=on?id:null;
}
function setOpen(id,on){
  const art=$('c-'+id);if(!art)return;
  art.classList.toggle('open',on);
  art.querySelector('.row-head').setAttribute('aria-expanded',String(on));
  art.querySelector('.detail').inert=!on;
}
function openRow(id,preferTab){
  const c=list.find(x=>x.id===id);if(!c)return;
  if(!(inTab(c,tab)&&matches(c))){tab=inTab(c,preferTab)?preferTab:'all';query='';$('q').value='';kind='all';render(false)}
  openId=null;toggle(id);
  $('c-'+id).scrollIntoView({behavior:'smooth',block:'start'});
}
function jump(t,g){
  tab=t;openId=null;query='';$('q').value='';kind='all';render(false);
  const target=g?document.querySelector('[data-group="'+g+'"]'):$('list');
  (target||$('list')).scrollIntoView({behavior:'smooth',block:'start'});
}
function render(scroll){
  drawTabs();drawList();
  if(scroll){const bar=$('bar');if(bar.getBoundingClientRect().top<=0)$('list').scrollIntoView({block:'start'})}
}

/* ---------- boot ---------- */
function fmtUpdated(s){
  const m=String(s||'').match(/(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}:\d{2}))?/);
  return m?(+m[2])+'월 '+(+m[3])+'일'+(m[4]?' '+m[4]:'')+' 기준':String(s||'');
}
function show(d){
  data=d;list=Array.isArray(d.campaigns)?d.campaigns.filter(c=>G[c.group]):[];
  $('updated').textContent=fmtUpdated(d.updated);
  drawHero();drawTimeline();render(false);
  $('gate').hidden=true;$('workspace').hidden=false;
  document.title='캠페인 대시보드';
}
function wire(){
  $('brand-ic').append(svg('logo',16));
  $('search-ic').append(svg('search',18));
  $('q').addEventListener('input',e=>{query=e.target.value.trim().toLowerCase();openId=null;drawList()});
  for(const b of $('kind').querySelectorAll('button'))b.addEventListener('click',()=>{kind=b.dataset.kind;openId=null;render(true)});
  const bar=$('bar');
  addEventListener('scroll',()=>bar.classList.toggle('stuck',bar.getBoundingClientRect().top<=0),{passive:true});
}

/* hosted gate: unchanged crypto contract */
let key;
function toKey(value){const s=value.trim().replace(/^.*#/,'');if(!/^[A-Za-z0-9_-]{43}$/.test(s))throw Error('invalid');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='),x=>x.charCodeAt(0))}
async function decrypt(name){const resp=await fetch('./data/'+name+'.bin',{cache:name==='index'?'no-store':'default',credentials:'omit',referrerPolicy:'no-referrer'});if(!resp.ok)throw Error('failed');const bytes=new Uint8Array(await resp.arrayBuffer());const zipped=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode(name)},key,bytes.slice(12));const stream=new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));return await new Response(stream).arrayBuffer()}
async function start(s){
  const err=$('gate-error');err.textContent='열람 권한을 확인하고 있어요';
  try{key=await crypto.subtle.importKey('raw',toKey(s),'AES-GCM',false,['decrypt']);const raw=await decrypt('index');show(JSON.parse(new TextDecoder().decode(raw)));$('key').value='';err.textContent=''}
  catch(e){err.textContent='열지 못했어요. 개인 열람 링크와 인터넷 연결을 확인해 주세요'}
}

function boot(){
  wire();
  if(window.CAMPAIGN_DATA){show(window.CAMPAIGN_DATA);return}
  $('unlock').addEventListener('submit',e=>{e.preventDefault();start($('key').value)});
  if(location.hash.length>1)start(location.hash.slice(1));
  setInterval(()=>{if(data){drawTimeline();drawTabs();}},10*60*1000);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
