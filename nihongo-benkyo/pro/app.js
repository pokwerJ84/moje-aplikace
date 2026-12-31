(()=>{"use strict";
const $=s=>document.querySelector(s), app=$("#app");
const KEY="benkyo-pro:journey-v2", OLD="benkyo-pro:";
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
const empty=()=>({xp:0,days:{},stages:{},review:{},known:{},marks:{},lesson:1,romaji:true,session:null,goal:30});
let state={...empty(),...get(KEY,{})},pack=null,lessons=[],words=[],wordMap=new Map(),view="journey",libLesson=0,libTab="words",libFilter="all",query="",limit=40,modal=null,selected=-1,notice="",offline=false;
const previous=get(OLD+"nb.known",{});for(const [k,v] of Object.entries(previous))if(v&&!Object.hasOwn(state.known,k))state.known[k]=true;
const oldResults=get(OLD+"nb.studyResults",{}),oldRecords=get(OLD+"nb.interactiveRecords",{});
if(!state.migratedV1){const days=get(OLD+"nb.interactiveStats",{});for(const [day,r] of Object.entries(days)){if(/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(r.answered)&&Number.isFinite(r.correct)&&r.answered>=r.correct&&r.correct>=0){const xp=r.correct*10+(r.answered-r.correct)*2;state.days[day]=Math.max(state.days[day]||0,xp)}}state.xp=Math.max(state.xp,Object.values(state.days).reduce((a,b)=>a+b,0));state.migratedV1=true}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm=s=>String(s??"").toLowerCase().trim().replace(/[。、！？,.!?]/g,"").replace(/\s+/g," ");
const unique=(a,key)=>[...new Map(a.filter(Boolean).map(x=>[key(x),x])).values()];
const shuf=a=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const date=(delta=0)=>{let d=new Date();d.setDate(d.getDate()+delta);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")};
function persist(){if(!put(KEY,state))notice="Progress cannot be saved in this browser. Export your progress before closing."}
function streak(){let i=state.days[date()]?0:1,n=0;while(state.days[date(-i)]){i++;n++}return n}
const stageInfo=[{id:"words",title:"Discover words",desc:"Meet vocabulary · 5 prompts",icon:"あ",kind:"words"},{id:"meaning",title:"Understand sentences",desc:"Find the meaning · 5 prompts",icon:"文",kind:"meaning"},{id:"build",title:"Make a sentence",desc:"Build and fill gaps · 5 prompts",icon:"▤",kind:"build"},{id:"master",title:"Checkpoint",desc:"Mixed challenge · 8 prompts",icon:"✦",kind:"master"}];
const chapterName=["First conversations","Everyday life","People & places","Connect your ideas","Real-world Japanese"];
const lesson=id=>lessons.find(l=>l.id===Number(id));
const stageKey=(l,s)=>l+":"+s;
const done=(l,s)=>!!state.stages[stageKey(l,s)]?.passed;
const count=l=>stageInfo.filter(s=>done(l,s.id)).length;
const stageNext=l=>stageInfo.find(s=>!done(l,s.id))||stageInfo[3];
const n2=n=>String(n).padStart(2,"0");
const wordKey=w=>"word:"+w.jp, sentKey=s=>"sentence:"+(s.tokens?.map(t=>t[0]).join("")||s.jp||"");
const english=s=>s.en||"";
function setup(p){if(p.format!=="nihongo-benkyo-pack-v1"||!Array.isArray(p.lessons)||!p.lessons.length)throw Error("Invalid lesson pack");pack=p;words=unique(p.vocabulary||p.lessons.flatMap(l=>l.words||[]),w=>w.id||w.jp);wordMap=new Map(words.map(w=>[w.id,w]));const excluded=new Set(["word-0115","word-0116","word-0117","word-0118"]);lessons=p.lessons.map(l=>({...l,words:unique((l.wordRefs||[]).map(id=>wordMap.get(id)).concat(l.words||[]),w=>w.id||w.jp).filter(w=>!excluded.has(w.id)),sentences:unique([...(l.sentenceBank||l.sentences||[]),...(l.questionsAndAnswers||[]).flatMap(q=>[q.question,q.answer]),...(l.exercises||[]).map(e=>e.answer),...(l.introductionPractice?.sentences||[])],s=>sentKey(s)).filter(s=>s.tokens?.length&&s.en&&s.romaji)}));words=words.filter(w=>!excluded.has(w.id));if(!lesson(state.lesson))state.lesson=lessons[0].id;if(!state.migratedV1Records){migrateOld(oldResults,oldRecords);state.migratedV1Records=true}}
function options(correct,pool,display){const key=norm(display(correct));const others=unique(pool.filter(x=>norm(display(x))&&norm(display(x))!==key),x=>norm(display(x)));const arr=shuf([correct,...shuf(others).slice(0,3)]);return arr.map(x=>({text:display(x),sub:typeof x==="object"&&display(x)!==x.en?x.jp:"",correct:x===correct}))}
function wordQuestion(w,l,reverse=false){const mode=reverse?"word-reverse":"word";return {id:mode+":"+wordKey(w),type:mode,lesson:l.id,key:wordKey(w),title:reverse?"Choose the Japanese":"Choose the meaning",jp:reverse?"":w.jp,romaji:reverse?"":w.romaji,prompt:reverse?w.en:"",answer:reverse?w.romaji+" · "+w.jp:w.en,options:options(w,[...l.words,...words],x=>reverse?x.romaji:x.en),source:w}}
function meaningQuestion(s,l){return {id:"meaning:"+sentKey(s),type:"meaning",lesson:l.id,key:sentKey(s),title:"What does this mean?",jp:s.jp||s.tokens.map(t=>t[0]).join(""),romaji:s.romaji,prompt:"",answer:s.en,options:options(s,l.sentences,x=>x.en),source:s}}
function tokenData(s){return s.tokens.map((t,i)=>({id:i,jp:t[0],type:t[1]||"phrase",ro:s.romajiTokens?.[i]?.[0]||t[2]||t[0]}))}
function buildQuestion(s,l){const tokens=tokenData(s);return {id:"build:"+sentKey(s),type:"build",lesson:l.id,key:sentKey(s),title:"Build the Japanese sentence",prompt:s.en,answer:s.romaji+" · "+(s.jp||tokens.map(t=>t.jp).join("")),tokens:shuf(tokens),correct:tokens.map(t=>t.id),source:s}}
function clozeQuestion(s,l){let tokens=tokenData(s);const candidates=tokens.filter(t=>["verb","suruverb","adj","na","part","noun"].includes(t.type));let target=(candidates.length?candidates:tokens)[Math.floor(Math.random()*(candidates.length||tokens.length))];let pool=l.sentences.flatMap(tokenData).filter(t=>t.type===target.type);if(unique(pool,t=>norm(t.ro)).length<4)pool=l.sentences.flatMap(tokenData);return {id:"cloze:"+sentKey(s)+":"+target.id,type:"cloze",lesson:l.id,key:sentKey(s),title:"Fill the missing word",prompt:s.en,answer:target.ro+" · "+target.jp,cloze:tokens.map(t=>t.id===target.id?{...t,blank:true}:t),options:options(target,pool,x=>x.ro).map(o=>({...o,sub:""})),source:s}}
function migrateOld(results,records){let entries=[...Object.entries(results||{}).map(([k,v])=>[k,v]),...Object.entries(records||{}).map(([k,v])=>[k,v?.last])];for(const [k,status] of entries){if(!["known","review"].includes(status))continue;try{let [kind,id,source]=JSON.parse(k);let l=lesson(id);if(!l||typeof source!=="string")continue;let w=kind==="word"?(wordMap.get(source)||l.words.find(w=>w.jp===source)):null;let sentence=!w?l.sentences.find(x=>x.id===source||sentKey(x)==="sentence:"+source||kind==="cloze"&&source.startsWith(x.id+"-")):null;if(!sentence&&kind==="exercise")sentence=l.exercises.find((e,i)=>e.id===source||e.prompt+"|"+e.answer.jp+"|"+i===source)?.answer;if(!sentence&&/^exercise-\d+$/.test(source))sentence=l.exercises[Number(source.slice(9))]?.answer;if(!w&&!sentence)continue;let q=w?wordQuestion(w,l):meaningQuestion(sentence,l);if(!Object.hasOwn(state.marks,q.key))state.marks[q.key]=status==="known"?"known":"again";if(status==="review"&&!state.review[q.id]&&Object.keys(state.review).length<300)state.review[q.id]=q;if(status==="known"&&!Object.hasOwn(state.known,q.key))state.known[q.key]=true}catch{}}}
function passesFilter(k){return libFilter==="all"||libFilter==="known"&&state.known[k]||libFilter==="again"&&(state.marks[k]==="again"||Object.values(state.review).some(q=>q.key===k))}
function makeRound(l,stage){const ws=shuf(l.words), ss=shuf(l.sentences.filter(s=>s.tokens.length>1));const all=ss.length?ss:shuf(l.sentences);const take=(a,i)=>a[i%a.length];let out=[];if(stage==="words")for(let i=0;i<5;i++)out.push(wordQuestion(take(ws,i),l,i%2===1));else if(stage==="meaning")for(let i=0;i<5;i++)out.push(meaningQuestion(take(all,i),l));else if(stage==="build")for(let i=0;i<5;i++)out.push(i%2===0?buildQuestion(take(all,i),l):clozeQuestion(take(all,i),l));else for(let i=0;i<8;i++)out.push(i%4===0?wordQuestion(take(ws,i),l,i===4):i%4===1?meaningQuestion(take(all,i),l):i%4===2?clozeQuestion(take(all,i),l):buildQuestion(take(all,i),l));return out}
function start(id,stage,qs=null){const l=lesson(id)||lessons[0];let questions=qs||makeRound(l,stage);if(!questions.length)return;state.lesson=l.id;state.session={lesson:l.id,stage,questions,index:0,answers:[],choice:null,tray:[],checked:false,correct:false,started:Date.now()};selected=-1;view="quiz";persist();render();scrollTo(0,0)}
function current(){return state.session?.questions[state.session.index]}
function answer(){let s=state.session,q=current();if(!s||s.checked||!q)return;if(q.type==="build"){if(s.tray.length!==q.correct.length)return;const map=new Map(q.tokens.map(t=>[t.id,t.jp]));s.correct=s.tray.map(id=>map.get(id)).join("")===q.correct.map(id=>map.get(id)).join("")}else{if(s.choice===null)return;s.correct=!!q.options[s.choice]?.correct}
s.checked=true;s.answers.push(s.correct);state.days[date()]=(state.days[date()]||0)+(s.correct?10:2);state.xp+=s.correct?10:2;state.marks[q.key]=s.correct?"known":"again";if(s.correct){state.known[q.key]=true;delete state.review[q.id]}else state.review[q.id]={...q,missed:Date.now()};persist();render()}
function advance(){const s=state.session;if(!s?.checked)return;if(s.index+1<s.questions.length){s.index++;s.checked=false;s.correct=false;s.choice=null;s.tray=[];selected=-1;persist();render();scrollTo(0,0);return}let correct=s.answers.filter(Boolean).length,total=s.questions.length,passed=correct/total>=.6;if(s.stage!=="review"){const k=stageKey(s.lesson,s.stage),old=state.stages[k]||{};state.stages[k]={passed:!!old.passed||passed,best:Math.max(old.best||0,correct),total,attempts:(old.attempts||0)+1};}s.finished=true;persist();view="finish";render();scrollTo(0,0)}
function go(v){view=v;modal=null;query="";limit=40;render();scrollTo(0,0)}
function top(){return `<header class="top"><div class="brand"><img src="apple-touch-icon.png" alt=""><span>Benkyo <em>Pro</em></span></div><div class="stats"><span class="stat fire" title="Study streak">◆ ${streak()}</span><span class="stat xp" title="Experience points">✦ ${state.xp} XP</span><button class="btn round secondary" data-action="settings" aria-label="Settings">⚙</button></div></header>`}
function nav(){return `<nav class="bottom" aria-label="Main navigation">${[["journey","◈","Journey"],["practice","▤","Practice"],["library","あ","Library"],["progress","▥","Progress"]].map(([id,ic,n])=>`<button class="navbtn ${view===id?"active":""}" data-nav="${id}" ${view===id?'aria-current="page"':""}><b aria-hidden="true">${ic}</b>${n}</button>`).join("")}</nav>`}
function meter(n){return `<div class="meter" role="progressbar" aria-valuenow="${Math.round(Math.min(100,n))}" aria-valuemin="0" aria-valuemax="100"><span style="width:${Math.max(0,Math.min(100,n))}%"></span></div>`}
function shell(content){return `<div class="shell">${top()}<main class="main">${notice?`<div class="notice">${esc(notice)} <button class="chip" data-action="dismiss">Dismiss</button></div>`:""}${content}</main>${nav()}</div>`}
function stageCard(l,s){let complete=done(l.id,s.id),active=!complete&&s===stageNext(l.id);return `<button class="path-card ${complete?"done":active?"current":""}" data-start="${l.id}:${s.id}"><span class="stage-icon ${s.kind}">${complete?"✓":s.icon}</span><span><strong>${s.title}</strong><small>${complete?"Completed · play again":s.desc}</small></span><span class="arrow">${complete?"↻":"›"}</span></button>`}
function journey(){let l=lesson(state.lesson),stage=stageNext(l.id),daily=state.days[date()]||0;let ch=Math.floor((l.id-1)/4);
return `<div class="title-row"><div><span class="eyebrow">Your Japanese journey</span><h1>Let's go!</h1><p>Small steps. Real Japanese.</p></div></div><section class="hero"><div><span class="eyebrow">Lesson ${n2(l.id)} · ${count(l.id)}/4 completed</span><h2>${esc(l.title)}</h2><p>${esc(stage.title)} · about 3 minutes</p><button class="btn primary" data-action="continue">${state.session&&!state.session.finished?"Resume study":"Start study"} →</button></div><div class="stamp" aria-hidden="true"><b>旅</b><span>✦</span></div></section><section class="panel daily"><div><b>Daily goal</b><p>${Math.min(daily,state.goal)} / ${state.goal} XP today</p></div><span class="badge">${daily>=state.goal?"Goal reached!":"✦ "+Math.max(0,state.goal-daily)+" XP to go"}</span>${meter(daily/state.goal*100)}</section><div class="section-head"><h2>Learning path</h2><select id="unit" aria-label="Choose lesson">${lessons.map(x=>`<option value="${x.id}" ${x.id===l.id?"selected":""}>${n2(x.id)} · ${esc(x.title)}</option>`).join("")}</select></div><div class="chapter"><span class="chapter-no">${n2(ch+1)}</span><div><h3>${chapterName[ch]||"Japanese journey"}</h3><p>Lesson ${n2(l.id)} · ${esc(l.title)}</p></div><span class="count">${count(l.id)}/4</span></div><div class="path">${stageInfo.map(s=>stageCard(l,s)).join("")}</div><div class="actions" style="margin-top:19px;justify-content:space-between"><button class="btn secondary" data-lesson="${l.id-1}" ${l.id<=1?"disabled":""}>← Previous</button><button class="btn secondary" data-lesson="${l.id+1}" ${l.id>=lessons.length?"disabled":""}>Next lesson →</button></div>`}
function practice(){let l=lesson(state.lesson),n=Object.keys(state.review).length;return `<div class="title-row"><div><span class="eyebrow">Training room</span><h1>Practice</h1><p>Pick a skill. Get better one round at a time.</p></div></div><section class="hero"><div><span class="eyebrow">Smart review</span><h2>${n?n+" tricky "+(n===1?"item":"items"):"Ready for a challenge?"}</h2><p>${n?"Retry the words and phrases you missed.":"A mixed round from your current lesson."}</p><button class="btn primary" data-action="review">${n?"Review mistakes":"Start challenge"} →</button></div><div class="stamp"><b>復</b></div></section><div class="section-head"><h2>Choose a skill</h2><select id="unit" aria-label="Choose lesson">${lessons.map(x=>`<option value="${x.id}" ${x.id===l.id?"selected":""}>Lesson ${n2(x.id)}</option>`).join("")}</select></div><div class="stack">${stageInfo.map(s=>stageCard(l,s)).join("")}</div><div class="section-head"><h2>Reference tools</h2></div><button class="list-card" data-action="open-library"><span><strong>Explore vocabulary and grammar</strong><small>All lesson materials and PDFs</small></span><span class="arrow">›</span></button>`}
function wordsFor(){return libLesson?lesson(libLesson)?.words||[]:words}
function groups(ws){let map=new Map();for(let w of ws){let key=w.variantGroup||w.id||w.jp;let a=map.get(key)||[];a.push(w);map.set(key,a)}return [...map.values()].map(a=>a.sort((x,y)=>(x.variantOrder||0)-(y.variantOrder||0)))}
function library(){let ls=libLesson?[lesson(libLesson)]:lessons;let q=norm(query), tabs=["words","sentences","grammar","exercises"];let content="",items=[];
if(libTab==="words"){items=groups(wordsFor()).filter(g=>g.some(w=>passesFilter(wordKey(w)))&&(!q||g.some(w=>norm([w.jp,w.romaji,w.en,w.group].join(" ")).includes(q))));content=items.slice(0,limit).map(g=>{let w=g[0];return `<button class="list-card" data-word="${esc(w.id)}"><span><strong>${esc(w.romaji)} <small>${esc(w.jp)}</small></strong>${g.length>1?`<small>${g.length} related forms</small>`:""}</span><span class="badge">${g.every(w=>state.known[wordKey(w)])?"✓ Known":esc(w.type)}</span></button>`}).join("")}
else if(libTab==="sentences"){items=ls.flatMap(l=>l.sentences.map((s,i)=>({l,s,i}))).filter(({s})=>passesFilter(sentKey(s))&&(!q||norm(s.en+" "+s.romaji+" "+s.jp).includes(q)));content=items.slice(0,limit).map(({l,s,i})=>`<button class="list-card" data-sentence="${l.id}:${i}"><span><strong>${esc(s.romaji)}</strong><small>${esc(s.jp||s.tokens.map(t=>t[0]).join(""))}</small></span><span class="badge">${state.known[sentKey(s)]?"✓ Known":n2(l.id)}</span></button>`).join("")}
else if(libTab==="grammar"){items=ls.flatMap(l=>l.grammar.map((g,i)=>({l,g,i}))).filter(({g})=>!q||norm(g.title+" "+g.explanation).includes(q));content=items.slice(0,limit).map(({l,g,i})=>`<button class="list-card" data-grammar="${l.id}:${i}"><span><strong>${esc(g.title)}</strong><small>Lesson ${n2(l.id)}</small></span><span class="arrow">›</span></button>`).join("")}
else{items=ls.flatMap(l=>l.exercises.map((e,i)=>({l,e,i}))).filter(({e})=>passesFilter(sentKey(e.answer))&&(!q||norm(e.prompt+" "+e.answer.romaji).includes(q)));content=items.slice(0,limit).map(({l,e,i})=>`<button class="list-card" data-exercise="${l.id}:${i}"><span><strong>${esc(e.prompt)}</strong><small>Lesson ${n2(l.id)}</small></span><span class="arrow">›</span></button>`).join("")}
return `<div class="title-row"><div><span class="eyebrow">Your study collection</span><h1>Library</h1><p>Look up anything from your 20 lessons.</p></div></div><div class="stack"><select id="library-lesson" aria-label="Library lesson"><option value="0">All lessons</option>${lessons.map(l=>`<option value="${l.id}" ${libLesson===l.id?"selected":""}>${n2(l.id)} · ${esc(l.title)}</option>`).join("")}</select><div class="chips">${tabs.map(t=>`<button class="chip ${libTab===t?"active":""}" data-tab="${t}">${t[0].toUpperCase()+t.slice(1)}</button>`).join("")}</div>${libTab!=="grammar"?`<div class="chips">${[["all","All"],["known","✓ Known"],["again","○ Review"]].map(([k,t])=>`<button class="chip ${libFilter===k?"active":""}" data-filter="${k}">${t}</button>`).join("")}</div>`:""}<input type="search" id="search" class="search" placeholder="Search Japanese or English" value="${esc(query)}" aria-label="Search library">${libLesson? `<a class="btn secondary" href="./PDF/Japanese_Lesson_${n2(libLesson)}_Color_Cards.pdf" target="_blank" rel="noopener">Open original lesson PDF ↗</a>`:""}<small>${items.length} results</small><div class="list">${content||'<div class="panel empty">No matching items.</div>'}</div>${items.length>limit?'<button class="btn full" data-action="more">Load more</button>':""}</div>`}
function progress(){const total=lessons.length*stageInfo.length,completed=lessons.reduce((sum,l)=>sum+count(l.id),0);let known=words.filter(w=>state.known[wordKey(w)]).length;let days=Array.from({length:7},(_,i)=>{let d=new Date();d.setDate(d.getDate()-(6-i));let xp=state.days[date(i-6)]||0;return `<div class="day ${xp?"active":""}"><span>${d.toLocaleDateString("en",{weekday:"short"})}</span><b>${xp?"✓":"·"}</b><span>${xp}</span></div>`}).join("");return `<div class="title-row"><div><span class="eyebrow">Your growth</span><h1>Progress</h1><p>Every small win counts.</p></div></div><div class="grid2"><div class="panel"><span class="eyebrow">Total XP</span><div class="big-number">${state.xp}</div></div><div class="panel"><span class="eyebrow">Day streak</span><div class="big-number">${streak()} <span style="color:#b56a36">◆</span></div></div><div class="panel"><span class="eyebrow">Words known</span><div class="big-number">${known}</div><small>of ${words.length}</small></div><div class="panel"><span class="eyebrow">Steps done</span><div class="big-number">${completed}</div><small>of ${total}</small></div></div><div class="section-head"><h2>Last 7 days</h2></div><div class="panel week">${days}</div><div class="section-head"><h2>Course map</h2><span class="badge">${Math.round(completed/total*100)}%</span></div><div class="panel stack">${meter(completed/total*100)}${lessons.map(l=>`<button class="list-card" data-journey-lesson="${l.id}"><span><strong>${n2(l.id)} · ${esc(l.title)}</strong><small>${count(l.id)} of 4 steps</small></span><span class="badge">${count(l.id)===4?"✓":"→"}</span></button>`).join("")}</div>`}
function tokenHtml(t,attrs="",extra=""){return `<button class="token ${esc(t.type)} ${extra}" ${attrs}>${esc(state.romaji?t.ro:t.jp)}${state.romaji?`<small>${esc(t.jp)}</small>`:""}</button>`}
function quiz(){let s=state.session,q=current();if(!q||s.finished){view="finish";return finish()}let checked=s.checked;let buttons="";if(q.type==="build"){const map=new Map(q.tokens.map(t=>[t.id,t]));buttons=`<div class="answer-tray">${s.tray.length?s.tray.map((id,i)=>tokenHtml(map.get(id),`data-tray="${i}" ${checked?"disabled":""}`,selected===i?"selected":"")).join(""):'<p>Tap the tiles in Japanese word order.</p>'}</div><div class="answer-bank">${q.tokens.filter(t=>!s.tray.includes(t.id)).map(t=>tokenHtml(t,`data-bank="${t.id}" ${checked?"disabled":""}`)).join("")}</div><div class="build-control"><button class="btn" data-move="-1" ${selected<=0||checked?"disabled":""}>←</button><button class="btn" data-move="1" ${selected<0||selected>=s.tray.length-1||checked?"disabled":""}>→</button><button class="btn" data-action="remove" ${selected<0||checked?"disabled":""}>Remove</button><button class="btn secondary" data-action="clear" ${!s.tray.length||checked?"disabled":""}>Clear</button></div><small>Tap a placed tile, then another tile to move it. Use arrows or Remove for precise edits.</small>`}
else{buttons=`<div class="list">${q.options.map((o,i)=>`<button class="option ${checked&&o.correct?"right":checked&&s.choice===i?"wrong":s.choice===i?"selected":""}" data-choice="${i}" ${checked?"disabled":""}><span class="letter">${String.fromCharCode(65+i)}</span><span class="opt-text">${esc(o.text)}${o.sub?`<small>${esc(o.sub)}</small>`:""}</span>${checked&&o.correct?"✓":""}</button>`).join("")}</div>`}
let prompt=q.type==="cloze"?`<div class="prompt-card"><div class="en">${esc(q.prompt)}</div><div class="token-row">${q.cloze.map(t=>t.blank?'<span class="token" style="min-width:64px">___</span>':`<span class="token ${esc(t.type)}">${esc(state.romaji?t.ro:t.jp)}${state.romaji?`<small>${esc(t.jp)}</small>`:""}</span>`).join("")}</div></div>`:q.jp?`<div class="prompt-card"><div class="kana">${esc(q.jp)}</div>${state.romaji?`<div class="roman">${esc(q.romaji)}</div>`:""}</div>`:`<div class="prompt-card"><div class="en">${esc(q.prompt)}</div></div>`;
let ready=q.type==="build"?s.tray.length===q.correct.length:s.choice!==null;
return `<main class="study"><div class="study-top"><button class="btn round secondary" data-action="exit" aria-label="Save and exit">×</button>${meter((s.index+Number(checked))/s.questions.length*100)}<span class="num">${s.index+1}/${s.questions.length}</span></div><div class="study-content"><span class="eyebrow">Lesson ${n2(q.lesson)} · ${s.stage==="review"?"Review":stageInfo.find(x=>x.id===s.stage)?.title||"Challenge"}</span><h1>${q.title}</h1>${prompt}${buttons}</div></main><footer class="study-footer ${checked?(s.correct?"success":"error"):""}"><div class="study-footer-inner">${checked?`<div class="feedback"><strong>${s.correct?"✓ Great job!":"Not quite — keep going!"}</strong><span>${esc(q.answer)}</span></div><button class="btn primary full" data-action="advance">Continue →</button>`:`<button class="btn primary full" data-action="check" ${ready?"":"disabled"}>Check answer</button>`}</div></footer>`}
function finish(){let s=state.session;if(!s)return journey();let total=s.questions.length,correct=s.answers.filter(Boolean).length;return `<main class="finish"><div class="award">✦</div><div><span class="eyebrow">Round complete</span><h1>${correct===total?"Excellent work!":"One step further!"}</h1><p>You finished ${total} short exercises.</p></div><div class="grid2"><div class="panel"><span class="eyebrow">Accuracy</span><div class="big-number">${Math.round(correct/total*100)}%</div></div><div class="panel"><span class="eyebrow">XP earned</span><div class="big-number">+${correct*10+(total-correct)*2}</div></div></div><p>${correct/total>=.6?"Your learning path has been updated.":"Try this step again to reach 60% and complete it."}</p><button class="btn primary full" data-action="finish">Back to journey →</button><button class="btn secondary full" data-action="retry">Practice this step again</button></main>`}
function dictionaryHead(jp){return String(jp||"").split(/[（(]/)[0].trim()}
function exampleSpelling(jp){return dictionaryHead(jp)}
const irregularSentenceRequests={
  "呼んでください":["呼びます","yobimasu"],"呼んで":["呼びます","yobimasu"],
  "書いて":["書きます","kakimasu"],"ください":["くださいます","kudasaimasu"]
};
function sentenceVerbForms(jp,ro,type){
  if(type!=="verb"&&type!=="suruverb"&&type!=="end")return [];
  if(type==="end"){
    if(!/^(?:です|でした|ではありません(?:でした)?|じゃありません(?:でした)?)$/.test(jp))return [];
    return [
      {label:"Present positive",jp:"です",ro:"desu"},
      {label:"Present negative",jp:"じゃありません",ro:"ja arimasen"},
      {label:"Past positive",jp:"でした",ro:"deshita"},
      {label:"Past negative",jp:"じゃありませんでした",ro:"ja arimasen deshita"}
    ];
  }
  const special=irregularSentenceRequests[jp];
  if(special){[jp,ro]=special;}
  const japanese=jp.match(/^(.*?)(?:ませんでした|ました|ません|ましょう|ます)$/u);
  const reading=String(ro||"").trim().toLowerCase().match(/^(.*?)(?:masen\s*deshita|mashita|masen|mashō|mashou|masu)$/i);
  if(!japanese||!reading)return [];
  return [
    ["Present positive","ます","masu"],["Present negative","ません","masen"],
    ["Past positive","ました","mashita"],["Past negative","ませんでした","masen deshita"]
  ].map(([label,j,r])=>({label,jp:japanese[1]+j,ro:reading[1]+r}));
}
// Sentence chips may already be inflected (or used as modifiers).
// Recover the adjective's headword before reusing the vocabulary conjugator.
function sentenceAdjectiveForms(jp,ro,type){
  if(!["adj","na"].includes(type)||!ro)return [];
  jp=exampleSpelling(jp);
  ro=String(ro).trim().toLowerCase().replace(/[.,!?。！？、]+$/g,"").replace(/\s+/g,"");
  if(!jp||!ro)return [];
  if(type==="adj"){
    if(jp.endsWith("です")&&ro.endsWith("desu")){jp=jp.slice(0,-2);ro=ro.slice(0,-4)}
    const endings=[
      ["くありませんでした","kuarimasendeshita"],["くありません","kuarimasen"],
      ["くなければ","kunakereba"],["くなかった","kunakatta"],["くない","kunai"],
      ["かった","katta"],["くて","kute"],["ければ","kereba"],["く","ku"],["い","i"]
    ];
    const ending=endings.find(([j,r])=>jp.endsWith(j)&&ro.endsWith(r));
    if(!ending)return [];
    const [j,r]=ending,stem=jp.slice(0,-j.length),reading=ro.slice(0,-r.length);
    if(!stem||!reading)return [];
    // ii has the irregular stem yo- (yokatta, yokunai, yokereba).
    if((stem==="よ"||stem==="良")&&(reading==="yo"||reading==="i")){jp="いい";ro="ii"}
    else{jp=stem+"い";ro=reading+"i"}
  }else{
    const endings=[
      ["ではありませんでした","dewaarimasendeshita"],["じゃありませんでした","jaarimasendeshita"],
      ["ではなかった","dewanakatta"],["じゃなかった","janakatta"],
      ["ではありません","dewaarimasen"],["じゃありません","jaarimasen"],
      ["ではない","dewanai"],["じゃない","janai"],["だった","datta"],
      ["でした","deshita"],["です","desu"],["だ","da"],["な","na"],["で","de"]
    ];
    const ending=endings.find(([j,r])=>jp.endsWith(j)&&ro.endsWith(r));
    if(ending){const [j,r]=ending;jp=jp.slice(0,-j.length);ro=ro.slice(0,-r.length)}
  }
  if(!jp||!ro)return [];
  const rowLabels=["Present positive","Present negative","Past positive","Past negative"];
  return wordForms({jp,romaji:ro,type}).map((form,i)=>({...form,label:rowLabels[i]}));
}
const politeVerbEndings=[
  ["Present / future","ます","masu"],["Negative","ません","masen"],["Past","ました","mashita"],
  ["Past negative","ませんでした","masen deshita"],["Suggestion","ましょう","mashō"]
];
function politeVerbForms(jp,ro){
  return politeVerbEndings.map(([label,japanese,romaji])=>({
    label, jp:jp.slice(0,-2)+japanese,ro:ro.slice(0,-4)+romaji
  }));
}
function wordForms(word){
  const jp=dictionaryHead(word.jp), ro=word.romaji.trim();
  if(["verb","suruverb"].includes(word.type)){
    const polite=dictionaryHead(word.polite);
    return polite.endsWith("ます")&&ro.endsWith("masu")&&!ro.includes("/")?politeVerbForms(polite,ro):[];
  }
  if(word.type==="adj"&&jp.endsWith("い")&&ro.endsWith("i")&&!ro.includes("/")&&!jp.includes("／")){
    const stem=jp==="いい"?"よ":jp.slice(0,-1), reading=ro==="ii"?"yo":ro.slice(0,-1);
    return [
      {label:"Present",jp:jp+"です",ro:ro+" desu",plain:ro,plainJp:jp},
      {label:"Negative",jp:stem+"くないです",ro:reading+"ku nai desu",plain:reading+"kunai",plainJp:stem+"くない"},
      {label:"Past",jp:stem+"かったです",ro:reading+"katta desu",plain:reading+"katta",plainJp:stem+"かった"},
      {label:"Past negative",jp:stem+"くなかったです",ro:reading+"ku nakatta desu",plain:reading+"kunakatta",plainJp:stem+"くなかった"}
    ];
  }
  if(word.type==="na"&&jp&&!/[／/]/.test(jp+ro)){
    return [
      {label:"Present",jp:jp+"です",ro:ro+" desu",plain:ro+" da",plainJp:jp+"だ"},
      {label:"Negative",jp:jp+"じゃありません",ro:ro+" ja arimasen",plain:ro+" ja nai",plainJp:jp+"じゃない"},
      {label:"Past",jp:jp+"でした",ro:ro+" deshita",plain:ro+" datta",plainJp:jp+"だった"},
      {label:"Past negative",jp:jp+"じゃありませんでした",ro:ro+" ja arimasen deshita",plain:ro+" ja nakatta",plainJp:jp+"じゃなかった"}
    ];
  }
  return [];
}
function formsHtml(forms){if(!forms.length)return "";return `<div class="forms"><h3>Word forms</h3>${forms.map(f=>`<div class="formrow"><span>${esc(f.label)}</span><strong>${esc(f.ro)} · ${esc(f.jp)}</strong>${f.plain?`<small>Casual: ${esc(f.plain)} · ${esc(f.plainJp)}</small>`:""}</div>`).join("")}</div>`}
function marksHtml(k){return `<div class="actions"><button class="btn mark good ${state.marks[k]==="known"?"active":""}" data-mark="known" data-key="${esc(k)}">✓ Knew it</button><button class="btn mark bad ${state.marks[k]==="again"?"active":""}" data-mark="again" data-key="${esc(k)}">○ Review</button></div>`}
function sentHtml(s,form=true){return `<div class="detail-card panel"><div class="token-row">${tokenData(s).map((t,i)=>tokenHtml(t,`data-form="${i}"`)).join("")}</div><p class="muted">${esc(s.romaji)}</p><button class="chip" data-action="eye" aria-label="Reveal English">◉ English</button><p class="translation">${esc(s.en)}</p><div id="forms-panel"></div>${marksHtml(sentKey(s))}</div>`}
function modalHtml(){if(!modal)return "";let title="",body="";
if(modal.kind==="word"){const w=wordMap.get(modal.id);if(!w)return "";const related=w.variantGroup?words.filter(x=>x.variantGroup===w.variantGroup).sort((a,b)=>(a.variantOrder||0)-(b.variantOrder||0)):[w];title=w.variantLabel||"Word card";body=related.map(x=>`<div class="panel detail-card"><div class="kana">${esc(x.jp)}</div><div class="roman">${esc(x.romaji)}</div>${x.register?`<span class="badge">${esc(x.register)}</span>`:""}<div style="margin:10px 0"><button class="chip" data-action="eye">◉ English</button><p class="translation">${esc(x.en)}${x.usage?" · "+esc(x.usage):""}</p></div>${marksHtml(wordKey(x))}${formsHtml(wordForms(x))}</div>`).join("");let e=lessons.flatMap(l=>l.sentences.map((s,i)=>({s,l,i}))).filter(({s})=>s.tokens.some(t=>dictionaryHead(t[0])===dictionaryHead(w.jp)||dictionaryHead(t[0])===dictionaryHead(w.polite))).slice(0,5);if(e.length)body+="<h3>In a sentence</h3>"+e.map(({s,l,i})=>`<button class="list-card" data-sentence="${l.id}:${i}"><span><strong>${esc(s.romaji)}</strong><small>Lesson ${n2(l.id)}</small></span>›</button>`).join("")}
else if(modal.kind==="sentence"){let l=lesson(modal.lesson),s=l.sentences[modal.index];title="Example sentence";body=sentHtml(s)}
else if(modal.kind==="grammar"){let l=lesson(modal.lesson),g=l.grammar[modal.index];title=g.title;body=`<div class="panel detail-card"><p>${esc(g.explanation)}</p></div>`}
else if(modal.kind==="exercise"){let l=lesson(modal.lesson),e=l.exercises[modal.index];title="Try it yourself";body=`<div class="panel detail-card"><p><strong>${esc(e.prompt)}</strong></p><button class="btn full" data-action="eye" style="margin-top:14px">Show model answer</button><div class="translation"><p class="roman">${esc(e.answer.romaji)}</p><p>${esc(e.answer.jp)}</p></div></div>${marksHtml(sentKey(e.answer))}<button class="btn primary" data-action="practice-exercise">Build this answer →</button>`}
else if(modal.kind==="settings"){title="Settings";body=`<div class="panel stack"><h3>Study preferences</h3><button class="btn full" data-action="romaji">Rōmaji: ${state.romaji?"On":"Off"}</button><label>Daily XP goal <select id="goal">${[20,30,50,100].map(n=>`<option ${state.goal===n?"selected":""}>${n}</option>`).join("")}</select></label></div><div class="panel stack"><h3>Your progress</h3><button class="btn" data-action="export">Export progress</button><button class="btn" data-action="import">Import progress</button><small>Merge a backup from Benkyo Pro or the original app.</small></div><div class="panel stack"><h3>Offline & updates</h3><button class="btn" data-action="download-pdf">Download all lesson PDFs</button><small id="pdf-status">Study content is cached after the first successful online load. PDFs are optional.</small><button class="btn" data-action="update">Check for updates</button><small>Benkyo Pro · Journey 2.0</small></div>`}
return `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><section class="modal-inner"><div class="modal-head"><h2>${esc(title)}</h2><button class="btn round secondary" data-action="close" aria-label="Close">×</button></div>${body}</section></div>`}
function render(){let content;if(!pack)return;if(view==="quiz")content=quiz();else if(view==="finish")content=finish();else content=shell(view==="journey"?journey():view==="practice"?practice():view==="library"?library():progress());app.innerHTML=content+modalHtml();document.body.style.overflow=modal?"hidden":""}
function review(){const qs=shuf(Object.values(state.review)).slice(0,8);if(qs.length)start(state.lesson,"review",qs);else start(state.lesson,"master")}
function exportProgress(){let data={format:"benkyo-pro-journey-v2",state,known:state.known,studyResults:state.marks};let a=document.createElement("a"),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));a.href=url;a.download="Benkyo_Pro_Journey_Progress.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function importProgress(p){if(p.format==="benkyo-pro-journey-v2"&&p.state){let x=p.state;for(const [k,v] of Object.entries(x.days||{}))state.days[k]=Math.max(state.days[k]||0,Number(v)||0);state.xp=Math.max(state.xp,Number(x.xp)||0);for(const [k,v] of Object.entries(x.stages||{})){let old=state.stages[k]||{};state.stages[k]={...v,passed:!!old.passed||!!v.passed,best:Math.max(old.best||0,v.best||0),attempts:Math.max(old.attempts||0,v.attempts||0)}}for(const [k,v] of Object.entries(x.review||{}))if(!state.review[k]&&v?.type&&v?.source)state.review[k]=v}else if(p.format!=="nihongo-progress-v1")throw Error("Unsupported progress file");else migrateOld(p.studyResults,p.interactiveRecords);for(const [k,v] of Object.entries(p.known||p.state?.known||{}))if(/^(word|sentence):/.test(k)&&v===true)state.known[k]=true;for(const [k,v] of Object.entries(p.studyResults||p.state?.marks||{}))if(!Object.hasOwn(state.marks,k)&&typeof v==="string")state.marks[k]=v;persist();notice="Progress imported. Existing progress was preserved.";modal=null;render()}
let registration=null;
async function updates(){if(!navigator.serviceWorker)return;try{registration=await navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"});const tryUpdate=()=>registration.update().catch(()=>{});window.addEventListener("online",tryUpdate);window.addEventListener("focus",tryUpdate);setInterval(()=>{if(document.visibilityState==="visible")tryUpdate()},60000);let previous=navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener("controllerchange",()=>{if(previous){if(state.session&&!state.session.finished){notice="A new version is ready. Your round is saved; reload after finishing."}else location.reload()}previous=navigator.serviceWorker.controller});if(registration.waiting)registration.waiting.postMessage({type:"SKIP_WAITING"});tryUpdate()}catch{}}
function downloadPDF(){const el=$("#pdf-status");if(!navigator.serviceWorker?.controller){if(el)el.textContent="Open the online app once, then try again.";return}let ch=new MessageChannel();ch.port1.onmessage=e=>{if(e.data?.type==="PDF_PROGRESS"){let status=$("#pdf-status");if(status)status.textContent=e.data.saved+" / "+e.data.total+" PDFs saved"+(e.data.done?".":"…");if(e.data.done)ch.port1.close()}};navigator.serviceWorker.controller.postMessage({type:"CACHE_PDFS"},[ch.port2])}
function doAction(action,e){let s=state.session,q=current();switch(action){
case "continue":if(s&&!s.finished){view="quiz";render();scrollTo(0,0)}else start(state.lesson,stageNext(state.lesson).id);break;
case "review":review();break;case "open-library":libLesson=state.lesson;go("library");break;case "dismiss":notice="";render();break;
case "settings":modal={kind:"settings"};render();break;case "close":modal=null;render();break;
case "exit":persist();go("journey");break;case "check":answer();break;case "advance":advance();break;
case "finish":{let l=state.session?.lesson||state.lesson;state.session=null;if(count(l)===4&&lesson(l+1))state.lesson=l+1;persist();go("journey");break}
case "retry":start(s.lesson,s.stage,s.stage==="review"?s.questions:null);break;
case "remove":if(s&&!s.checked&&selected>=0){s.tray.splice(selected,1);selected=-1;persist();render()}break;case "clear":if(s&&!s.checked){s.tray=[];selected=-1;persist();render()}break;
case "more":limit+=40;render();break;case "eye":{let p=e.closest(".detail-card")?.querySelector(".translation")||e.nextElementSibling;if(p){p.classList.toggle("visible");e.textContent=p.classList.contains("visible")?"◉ Hide":"◉ English / answer"}break}
case "romaji":state.romaji=!state.romaji;persist();render();break;case "export":exportProgress();break;case "import":$("#import").click();break;case "download-pdf":downloadPDF();break;
case "update":if(registration)registration.update().then(()=>{notice="Update checked. Your progress is saved.";modal=null;render()}).catch(()=>{notice="Update check failed. Try again online.";modal=null;render()});break;
case "practice-exercise":{let l=lesson(modal.lesson),s=l.exercises[modal.index].answer;modal=null;start(l.id,"review",[buildQuestion(s,l)]);break}
}}
app.addEventListener("click",e=>{let b=e.target.closest("button");if(!b||b.disabled)return;
let d=b.dataset,s=state.session;if(d.nav){go(d.nav);return}
if(d.start){let [id,k]=d.start.split(":");start(id,k);return}
if(d.lesson||d.journeyLesson){state.lesson=Number(d.lesson||d.journeyLesson);persist();go("journey");return}
if(d.tab){libTab=d.tab;libFilter="all";limit=40;render();return}
if(d.filter){libFilter=d.filter;limit=40;render();return}
if(d.word){modal={kind:"word",id:d.word};render();return}
for(const kind of ["sentence","grammar","exercise"]){if(d[kind]){const [id,i]=d[kind].split(":");modal={kind,lesson:Number(id),index:Number(i)};render();return}}
if(d.mark){state.marks[d.key]=d.mark;state.known[d.key]=d.mark==="known";if(d.mark==="again"){let l=lesson(modal?.lesson||libLesson||state.lesson)||lessons[0],w=words.find(w=>wordKey(w)===d.key),sent=l.sentences.find(x=>sentKey(x)===d.key)||lessons.flatMap(l=>l.sentences).find(x=>sentKey(x)===d.key);if(w){let q=wordQuestion(w,l);state.review[q.id]=q}else if(sent){let q=meaningQuestion(sent,l);state.review[q.id]=q}}persist();render();return}
if(d.form!==undefined&&modal?.kind==="sentence"){let sent=lesson(modal.lesson).sentences[modal.index],t=tokenData(sent)[Number(d.form)],f=sentenceVerbForms(t.jp,t.ro,t.type);if(!f.length)f=sentenceAdjectiveForms(t.jp,t.ro,t.type);let box=$("#forms-panel");if(box){if(box.dataset.i===d.form){box.innerHTML="";delete box.dataset.i}else{box.dataset.i=d.form;box.innerHTML=formsHtml(f)||"<small>No conjugation for this word.</small>"}}return}
if(d.choice!==undefined&&s&&!s.checked){s.choice=Number(d.choice);persist();render();return}
if(d.bank!==undefined&&s&&!s.checked){let id=Number(d.bank);if(!s.tray.includes(id)){if(selected>=0){s.tray.splice(selected,0,id);selected++}else s.tray.push(id);persist();render()}return}
if(d.tray!==undefined&&s&&!s.checked){let i=Number(d.tray);if(selected===i)selected=-1;else if(selected<0)selected=i;else{const [id]=s.tray.splice(selected,1);s.tray.splice(i,0,id);selected=i}persist();render();return}
if(d.move!==undefined&&s&&!s.checked){const to=selected+Number(d.move);if(selected>=0&&to>=0&&to<s.tray.length){[s.tray[to],s.tray[selected]]=[s.tray[selected],s.tray[to]];selected=to;persist();render()}return}
if(d.action)doAction(d.action,b)
});
app.addEventListener("change",e=>{let id=e.target.id;if(id==="unit"){state.lesson=Number(e.target.value);persist();render()}else if(id==="library-lesson"){libLesson=Number(e.target.value);limit=40;render()}else if(id==="goal"){state.goal=Number(e.target.value);persist();render()}});
app.addEventListener("input",e=>{if(e.target.id==="search"){query=e.target.value;limit=40;let pos=e.target.selectionStart;render();let input=$("#search");input.focus();input.setSelectionRange(pos,pos)}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&modal){modal=null;render()}});
$("#import").addEventListener("change",async e=>{try{importProgress(JSON.parse(await e.target.files[0].text()))}catch(err){notice=err.message;modal=null;render()}e.target.value=""});
async function boot(){let controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000),loaded=false;
try{let response=await fetch("./lessons.json",{signal:controller.signal});if(!response.ok||response.redirected)throw Error("Lesson pack unavailable.");setup(await response.json());loaded=true}catch(err){try{let c=await caches.open("benkyo-journey-pack-v2"),r=await c.match(new URL("./lessons.json",location.href));if(!r)throw err;setup(await r.json());loaded=true}catch{}}finally{clearTimeout(timer)}
if(!loaded){app.innerHTML='<main class="loading"><div class="loading-mark">べ</div><h1>Lessons could not load</h1><p>Connect once to Wi-Fi or mobile data, then retry.</p><button class="btn primary" id="retry-load">Try again</button></main>';$("#retry-load").onclick=()=>location.reload();return}
persist();render();updates();try{caches.open("benkyo-journey-pack-v2").then(c=>c.put(new URL("./lessons.json",location.href),new Response(JSON.stringify(pack),{headers:{"Content-Type":"application/json"}}))).catch(()=>{})}catch{}}
if(typeof globalThis!=="undefined"&&globalThis.__BENKYO_TEST__){globalThis.__BENKYO_TEST_API__={setup,makeRound,wordQuestion,meaningQuestion,buildQuestion,clozeQuestion,stageInfo,start,answer,advance,current,go,render,importProgress,wordForms,sentenceVerbForms,sentenceAdjectiveForms,get state(){return state},get lessons(){return lessons},get words(){return words},get view(){return view}}}else boot();
})();
