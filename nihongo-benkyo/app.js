(()=>{"use strict";
const $=s=>document.querySelector(s), main=$("#main"), fileInput=$("#import"), pdfInput=$("#pdfimport");
const labels={noun:"Noun",verb:"Verb",suruverb:"Suru verb",adj:"I-adjective",na:"Na-adjective",time:"Time / number",suru:"Suru noun",adv:"Adverb",end:"Ending",part:"Particle",phrase:"Expression"};
const defaults={view:"lessons",scope:"all",romaji:true,english:true,theme:"light",practiceType:"words",direction:"jp",mode:"flash",onlyNew:false,exampleMode:"sheet",japaneseVoice:""};
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
let prefs={...defaults,...load("nb.prefs",{})},known=load("nb.known",{}),lessons=[],db=null,view="lessons",search="",index=0,deck=[],flipped=false,selected=-1,choices=[],score=0,attempts=0,readerId=0,pageIndex=0,pdfURL="",pdfTarget=0,notice="",busy=false;
if(known["sentence:ヤルダです"]){
  known["sentence:田中です"]=true;
  delete known["sentence:ヤルダです"];
  save("nb.known",known);
}
const storePrefs=()=>save("nb.prefs",prefs);
const el=(tag,cls="",txt="")=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined&&txt!=="")n.textContent=txt;return n};
const add=(p,...nodes)=>{for(const n of nodes)if(n)p.append(n);return p};
const btn=(txt,fn,cls="")=>{const b=el("button",cls,txt);b.type="button";b.addEventListener("click",fn);return b};
const para=(txt,cls="")=>el("p",cls,txt);
const card=(...n)=>add(el("section","card"),...n);
const row=(...n)=>add(el("div","row"),...n);
const actions=(...n)=>add(el("div","actionrow"),...n);
const header=(title,sub)=>{main.append(el("h1","",title));if(sub)main.append(para(sub,"muted"))};
const titleId=n=>String(n).padStart(2,"0");
const findLesson=id=>lessons.find(l=>l.id===Number(id));
const chosen=()=>prefs.scope==="all"?lessons:lessons.filter(l=>String(l.id)===String(prefs.scope));
const wordKey=w=>"word:"+w.jp;
const sentenceText=s=>s.tokens.map(t=>t[0]).join("");
const sentenceKey=s=>"sentence:"+sentenceText(s);
const key=x=>x.kind==="sentences"?sentenceKey(x):wordKey(x);
const entries=(kind,ls=chosen())=>{const seen=new Set(),out=[];for(const l of ls)for(const item of (kind==="sentences"?l.sentences:l.words)){const x={...item,kind,lesson:l.id},k=key(x);if(!seen.has(k)){seen.add(k);out.push(x)}}return out};
const progress=(ls=chosen())=>{let a=entries("words",ls),b=entries("sentences",ls);return {words:a.length,learned:a.filter(w=>known[key(w)]).length,sentences:b.length,slearned:b.filter(s=>known[key(s)]).length}};
const mark=(x,value)=>{if(value)known[key(x)]=true;else delete known[key(x)];if(!save("nb.known",known))notice="Progress could not be saved on this device."};
const toggle=x=>{mark(x,!known[key(x)]);render()};
const bar=(n,t)=>{let d=el("div","bar"),i=el("i");i.style.width=(t?100*n/t:0)+"%";d.append(i);return d};
const token=(text,type)=>{const t=el("span","token "+(labels[type]?type:"phrase"));t.lang="ja";t.dataset.p=text;if(type==="suruverb"){let m=text.match(/^(.+?)(する|します|しました|しませんでした|しません|しましょう|して)$/);if(m){t.append(el("span","inset",m[1]),document.createTextNode(m[2]));return t}}t.textContent=text;return t};
const studyToken=(jp,type,ro)=>{if(!prefs.romaji||!ro)return token(jp,type);const shape=token(jp,type);shape.lang="ja-Latn";shape.replaceChildren();if(type==="suruverb"){const m=ro.match(/^(.+?)\s+(shimasu|shimashita|shimasen deshita|shimasen|shimashō|suru|shite)$/i);if(m)shape.append(el("span","inset",m[1]),document.createTextNode(m[2]));else shape.textContent=ro}else shape.textContent=ro;shape.classList.add("roman-token");let below=el("span","token-jp",jp);below.lang="ja";return add(el("span","token-pair"),shape,below)};
const wordCard=x=>studyToken(x.jp,x.type,x.romaji);
const compoundParticleReadings={
  "へも":"e mo","にも":"ni mo","でも":"de mo","とも":"to mo","をも":"o mo",
  "には":"ni wa","では":"de wa","とは":"to wa","からも":"kara mo","までは":"made wa"
};
function sentenceReadings(sentence,form=null){
  const tokens=sentence.tokens;
  if(tokens.every(token=>token[2]))return tokens.map(token=>token[2]);
  const words=sentence.romaji.toLowerCase().replace(/[.,!?。！？、]/g," ").trim().split(/\s+/);
  if(tokens.length===1)return [words.join(" ")];
  let offset=0;
  const readings=[];
  for(const [jp,type,reading] of tokens){
    const known=reading||(form&&exampleSpelling(jp)===form.jp?form.ro:
      type==="part"&&Object.hasOwn(compoundParticleReadings,jp)?compoundParticleReadings[jp]:null);
    const size=known?known.trim().split(/\s+/).length:1;
    const segment=words.slice(offset,offset+size).join(" ");
    if(!segment||(known&&normalize(segment)!==normalize(known)))return null;
    readings.push(segment);
    offset+=size;
  }
  return offset===words.length?readings:null;
}
function sentenceLine(sentence,highlight=null){
  const aligned=sentenceReadings(sentence);
  const line=el("div","cardline");
  for(const [i,[jp,type]] of sentence.tokens.entries()){
    const chip=studyToken(jp,type,aligned?.[i]);
    if(highlight?.has(i))chip.classList.add("example-target");
    line.append(chip);
  }
  if(highlight){
    line.classList.add("example-token-row");
    line.tabIndex=0;
    line.setAttribute("role","group");
    line.setAttribute("aria-label","Japanese example sentence");
  }
  if(!prefs.romaji||aligned)return line;
  const reading=para(sentence.romaji,highlight?"muted example-romaji":"muted full");
  reading.lang="ja-Latn";
  if(highlight)return add(el("div","example-sentence"),reading,line);
  line.append(reading);
  return line;
}
const legend=()=>{let d=el("div","legend");for(const t of ["noun","verb","adj","na","time","suru","end","adv","part"])d.append(token(labels[t],t));return d};
function japaneseVoices(){
  const voices=window.speechSynthesis?.getVoices()??[];
  const rank=voice=>Number(/premium|enhanced|natural|neural|wavenet/i.test(voice.name))*4+
    Number(/^ja[-_]jp$/i.test(voice.lang))*2+Number(voice.default);
  return voices.filter(voice=>/^ja(?:[-_]|$)/i.test(voice.lang)).sort((a,b)=>rank(b)-rank(a));
}
const recordingVoice="nihongo-recordings";
const RecordingAudioContext=window.AudioContext||window.webkitAudioContext;
let recordingContext,recordingSource,recordingIndex,recordingPack,audioSequence=0;
function fetchRecordingFile(path,read){
  return fetch("./audio/"+path).then(response=>{
    if(!response.ok)throw Error("Audio file unavailable");
    return read(response);
  });
}
async function playRecordedJapanese(text,sequence){
  recordingContext??=new RecordingAudioContext();
  await recordingContext.resume();
  recordingIndex??=fetchRecordingFile("index.json",response=>response.json()).catch(error=>{
    recordingIndex=null;
    throw error;
  });
  const index=await recordingIndex;
  if(sequence!==audioSequence)return false;
  const key=text.normalize("NFKC").replace(/\s+/g,"").replace(/[。！？!?.,、]+$/u,"");
  if(!Object.hasOwn(index,key))return false;
  const [pack,offset,length]=index[key];
  if(recordingPack?.pack!==pack){
    const promise=fetchRecordingFile(pack+".bin",response=>response.arrayBuffer()).catch(error=>{
      if(recordingPack?.promise===promise)recordingPack=null;
      throw error;
    });
    recordingPack={pack,promise};
  }
  const data=await recordingPack.promise;
  if(sequence!==audioSequence)return false;
  const buffer=await recordingContext.decodeAudioData(data.slice(offset,offset+length));
  if(sequence!==audioSequence)return false;
  const source=recordingContext.createBufferSource();
  source.buffer=buffer;
  source.connect(recordingContext.destination);
  source.onended=()=>{if(recordingSource===source)recordingSource=null;};
  recordingSource=source;
  source.start();
  return true;
}
function audio(text){
  const sequence=++audioSequence;
  window.speechSynthesis?.cancel();
  if(recordingSource){
    recordingSource.stop();
    recordingSource=null;
  }
  const deviceVoice=prefs.japaneseVoice&&prefs.japaneseVoice!==recordingVoice&&
    japaneseVoices().some(voice=>voice.voiceURI===prefs.japaneseVoice);
  if(RecordingAudioContext&&!deviceVoice){
    playRecordedJapanese(text,sequence).catch(()=>false).then(played=>{
      if(!played&&sequence===audioSequence)speakOnDevice(text);
    });
  }else{
    speakOnDevice(text);
  }
}
function speakOnDevice(text){
  const speech=window.speechSynthesis;
  if(!speech){alert("Japanese speech is not available on this browser.");return;}
  const voices=japaneseVoices();
  const voice=voices.find(candidate=>candidate.voiceURI===prefs.japaneseVoice)??voices[0];
  const utterance=new SpeechSynthesisUtterance(text);
  utterance.lang=voice?.lang||"ja-JP";
  utterance.rate=.9;
  if(voice)utterance.voice=voice;
  speech.speak(utterance);
}
function refreshJapaneseVoiceOptions(){
  const select=$("#japanese-voice");
  if(!select)return;
  const voices=japaneseVoices();
  const option=(value,label)=>{
    const node=el("option","",label);
    node.value=value;
    return node;
  };
  const choices=[option("",RecordingAudioContext?"Automatic · Nihongo voice":"Automatic")];
  if(RecordingAudioContext)choices.push(option(recordingVoice,"Nihongo voice"));
  choices.push(...voices.map(voice=>option(voice.voiceURI,voice.name)));
  select.replaceChildren(...choices);
  select.value=choices.some(choice=>choice.value===prefs.japaneseVoice)?prefs.japaneseVoice:"";
  select.disabled=choices.length===1;
  $("#japanese-voice-status").textContent=RecordingAudioContext?
    "The Nihongo voice is available for included study material. Other text uses your device voice.":
    voices.length?"":"No Japanese voices are listed by this browser.";
}
function japaneseAudioSettings(){
  const select=el("select");
  select.id="japanese-voice";
  select.setAttribute("aria-label","Japanese voice");
  select.onchange=()=>{
    prefs.japaneseVoice=select.value;
    storePrefs();
  };
  const status=el("small","muted");
  status.id="japanese-voice-status";
  const preview=btn("▶ Preview voice",()=>audio("こんにちは。今日はいい天気ですね。"));
  preview.disabled=!RecordingAudioContext&&!window.speechSynthesis;
  return card(el("h3","","Japanese voice"),add(el("div","controls"),select,preview,status));
}
const audioBtn=t=>{let b=btn("▶",()=>audio(t));b.setAttribute("aria-label","Listen in Japanese");return b};
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function scopeControl(){let sel=el("select");sel.setAttribute("aria-label","Study scope");const opts=[["all","All lessons"],...lessons.map(l=>[String(l.id),titleId(l.id)+" · "+l.title])];for(const [v,t] of opts){let o=el("option","",t);o.value=v;sel.append(o)}sel.value=String(prefs.scope);sel.onchange=()=>{prefs.scope=sel.value;storePrefs();search="";resetDeck();render()};return sel}
function chooseScope(id){prefs.scope=String(id);storePrefs();search="";resetDeck()}
function nav(to){view=to;if(reloadPending&&to!=="practice"&&to!=="reader"&&to!=="blanks"&&to!=="builder"&&to!=="review"&&to!=="listen"&&!busy){location.reload();return;}search="";if(to==="grammar")grammarTab="lesson";if(to==="practice")resetDeck();if(to==="blanks")resetBlanks();if(to!=="reader"&&pdfURL){URL.revokeObjectURL(pdfURL);pdfURL=""}render();window.scrollTo(0,0)}
function openReader(id){readerId=id;pageIndex=0;view="reader";render();window.scrollTo(0,0)}
function openDB(){return new Promise((resolve,reject)=>{let r=indexedDB.open("nihongo-benkyo-local-v1",1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains("lessons"))r.result.createObjectStore("lessons",{keyPath:"id"})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function readDB(){return new Promise((resolve,reject)=>{let r=db.transaction("lessons").objectStore("lessons").getAll();r.onsuccess=()=>resolve(r.result.sort((a,b)=>a.id-b.id));r.onerror=()=>reject(r.error)})}
function writeDB(list){return new Promise((resolve,reject)=>{let tx=db.transaction("lessons","readwrite");let s=tx.objectStore("lessons");for(const l of list)s.put(l);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
function validLesson(l){return l&&Number.isInteger(l.id)&&l.id>0&&typeof l.title==="string"&&Array.isArray(l.words)&&Array.isArray(l.sentences)&&l.words.every(w=>w&&typeof w.jp==="string"&&typeof w.en==="string"&&typeof w.romaji==="string")&&l.sentences.every(s=>s&&typeof s.en==="string"&&typeof s.romaji==="string"&&Array.isArray(s.tokens)&&s.tokens.length&&s.tokens.every(t=>Array.isArray(t)&&typeof t[0]==="string"&&typeof t[1]==="string"))&&(!l.pdf||typeof l.pdf==="string")&&(!l.pdfPath||l.pdfPath===builtInPdfPath(l))&&(!l.pages||Array.isArray(l.pages)&&l.pages.every(p=>typeof p==="string"))}
async function importPack(f){if(!f)return;busy=true;notice="Importing study pack…";render();try{let p=JSON.parse(await f.text());if(p.format!=="nihongo-benkyo-pack-v1"||!Array.isArray(p.lessons)||!p.lessons.length||!p.lessons.every(validLesson))throw Error("This is not a valid Nihongo Benkyo lesson pack.");if(!db)throw Error("Local storage is unavailable. Please open the app in a normal browser.");await writeDB(p.lessons);lessons=await readDB();prefs.scope="all";storePrefs();resetDeck();notice="Imported "+p.lessons.length+" lessons. Your study progress is preserved.";view="lessons";if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{})}catch(e){notice="Import failed: "+e.message}finally{busy=false;fileInput.value="";render()}}
fileInput.onchange=()=>importPack(fileInput.files[0]);
pdfInput.onchange=async()=>{let f=pdfInput.files[0],l=findLesson(pdfTarget);if(!f||!l)return;try{if(!db)throw Error("Local storage unavailable");if(f.type!=="application/pdf"&&!f.name.toLowerCase().endsWith(".pdf"))throw Error("Select a PDF file");let data=new Uint8Array(await f.arrayBuffer()),str="";for(let i=0;i<data.length;i+=8192)str+=String.fromCharCode(...data.subarray(i,i+8192));let updated={...l,pdf:btoa(str),pages:[]};await writeDB([updated]);lessons=await readDB();notice="PDF updated for lesson "+titleId(l.id);pageIndex=0;render()}catch(e){notice=e.message;render()}finally{pdfInput.value=""}};
function builtInPdfPath(l){return "./PDF/Japanese_Lesson_"+titleId(l.id)+"_Color_Cards.pdf"}
function pdfLink(l){if(l.pdfPath===builtInPdfPath(l)&&!l.pdf)return l.pdfPath;if(pdfURL)URL.revokeObjectURL(pdfURL);const data=atob(l.pdf),bytes=Uint8Array.from(data,c=>c.charCodeAt(0));pdfURL=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));return pdfURL}
function home(){header("Study Japanese","Your lessons, your pace.");let p=progress(lessons);main.append(card(row(el("strong","","Vocabulary progress"),el("strong","",p.learned+" / "+p.words)),bar(p.learned,p.words),row(el("small","",p.slearned+" / "+p.sentences+" sentences learned"),el("small","",lessons.length+" lessons"))));let grid=el("div","grid");for(const [t,desc,v] of [["Vocabulary","Japanese · rōmaji · English","words"],["Sentences","Classroom color cards","sentences"],["Flashcards","Recall in both directions","practice"],["Quiz","Test your understanding","quiz"],["Sentence Builder","Create your own colored sentences","builder"]]){let b=btn("",()=>{if(v==="quiz"){prefs.mode="quiz";storePrefs();nav("practice")}else{if(v==="practice"){prefs.mode="flash";storePrefs()}nav(v)}},"tile");b.append(el("strong","",t),el("small","",desc));grid.append(b)}main.append(grid,el("h2","","Lesson library"));if(!lessons.length){main.append(card(el("h3","","Import your lesson pack"),para("Choose the Nihongo Benkyo JSON pack. It contains the original lesson PDFs, vocabulary and sentence cards. The pack stays on this device.","muted"),btn("Import lessons",()=>fileInput.click(),"primary full")));return}
for(const l of lessons){let p=progress([l]),box=el("section","card"),top=el("div","lesson");let num=el("div","num",titleId(l.id)),info=add(el("div","grow"),el("h3","",l.title),el("small","",(l.date||"")+" · "+p.words+" words · "+p.sentences+" sentences"));top.append(num,info);box.append(top,bar(p.learned,p.words),actions(btn((l.pdf||l.pdfPath)?"Read PDF":"PDF unavailable",()=>openReader(l.id)),btn("Study",()=>{chooseScope(l.id);nav("words")},"primary")));main.append(box)}main.append(btn("Add / update lesson pack",()=>fileInput.click(),"full"))}
function reader(){let l=findLesson(readerId);if(!l){nav("lessons");return}header("Lesson "+titleId(l.id),l.title);main.append(row(btn("‹ Library",()=>nav("lessons")),btn("Study this lesson",()=>{chooseScope(l.id);nav("words")},"primary")));if(!l.pdf&&!l.pdfPath){main.append(card(para("No original PDF attached."),btn("Import PDF",()=>{pdfTarget=l.id;pdfInput.click()})));return}let url=pdfLink(l),open=el("a","button primary","Open original PDF");open.href=url;open.target="_blank";open.rel="noopener";let dl=el("a","button","Save PDF");dl.href=url;dl.download="Japanese_Lesson_"+titleId(l.id)+"_Color_Cards.pdf";main.append(actions(open,dl));if(!l.pages?.length){main.append(card(para("Open the PDF above to read all pages in your device's PDF viewer.","muted")));return}let toolbar=el("div","reader-toolbar");const update=()=>{let p=l.pages[pageIndex];img.src="data:image/jpeg;base64,"+p;img.alt="Lesson "+titleId(l.id)+", page "+(pageIndex+1);pageLabel.textContent="Page "+(pageIndex+1)+" / "+l.pages.length;prev.disabled=pageIndex===0;next.disabled=pageIndex===l.pages.length-1;pageSelect.value=String(pageIndex)};let prev=btn("‹",()=>{pageIndex--;update()}),next=btn("›",()=>{pageIndex++;update()}),pageLabel=el("small"),pageSelect=el("select");pageSelect.setAttribute("aria-label","Jump to PDF page");for(let i=0;i<l.pages.length;i++){let o=el("option","",String(i+1));o.value=String(i);pageSelect.append(o)}pageSelect.onchange=()=>{pageIndex=Number(pageSelect.value);update()};toolbar.append(prev,pageLabel,pageSelect,next);let img=el("img");let panel=add(el("div","reader"),toolbar,img);main.append(panel,para("Swipe or use the arrows to change page. Open the original PDF for full-resolution zoom and printing.","muted"));let sx=0,sy=0;img.addEventListener("touchstart",e=>{if(e.touches.length===1){sx=e.touches[0].clientX;sy=e.touches[0].clientY}},{passive:true});img.addEventListener("touchend",e=>{if(e.changedTouches.length===1){let dx=e.changedTouches[0].clientX-sx,dy=e.changedTouches[0].clientY-sy;if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.5){pageIndex=Math.max(0,Math.min(l.pages.length-1,pageIndex+(dx<0?1:-1)));update()}}},{passive:true});update()}
function listControls(kind){
  const controls=el("div","controls");
  controls.append(scopeControl());
  const input=el("input");
  input.type="search";
  input.placeholder="Search Japanese, rōmaji, English…";
  input.value=search;
  input.setAttribute("aria-label","Search");
  input.oninput=()=>{search=input.value;drawList(kind)};
  controls.append(input);
  if(kind==="words"){
    const modes=[["type","By word type"],["topic","By topic"],["list","List"]];
    controls.append(actions(...modes.map(([mode,title])=>btn(title,()=>{
      const scope=vocabularyModeScope();
      activeVocabularyModes.set(scope,mode);
      save(vocabularyModeKey(scope),mode);
      render();
    },vocabularyMode()===mode?"selected":""))));
  }else{
    controls.append(add(el("div","chips"),btn(prefs.romaji?"Rōmaji: on":"Rōmaji: off",()=>{
      prefs.romaji=!prefs.romaji;storePrefs();render();
    }),btn(prefs.english?"English: on":"English: off",()=>{
      prefs.english=!prefs.english;storePrefs();render();
    })));
  }
  return controls;
}
function normalize(s){return String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()}

const lessonVocabularyTopics={
  16:["Age","Days of the week","Months","Days of the month","Family and food"],
  17:["Dates","Birthdays","Questions","Age","Events","Introductions","Review","Months","Days of the month"]
};
const activeVocabularyModes=new Map();
function vocabularyModeScope(){
  return Object.hasOwn(lessonVocabularyTopics,prefs.scope)?String(prefs.scope):"all";
}
function vocabularyModeKey(scope){
  return scope==="all"?"nb.vocabularyMode":"nb.vocabularyMode."+scope;
}
function vocabularyMode(){
  const scope=vocabularyModeScope();
  const defaultMode=scope==="all"?"type":"topic";
  const mode=activeVocabularyModes.get(scope)??load(vocabularyModeKey(scope),defaultMode);
  return ["type","topic","list"].includes(mode)?mode:defaultMode;
}
function compactWordCard(x,{showLesson=false,showVerbClass=false}={}){
  const cell=el("details","related-word vocabulary-word");
  const content=el("summary","vocabulary-summary");
  cell.setAttribute("name","vocabulary-cards");
  cell.append(content);
  content.append(add(el("span","vocabulary-headword"),wordCard(x)),el("span","related-meaning",x.en));
  if(showVerbClass&&isVerb(x)){
    const label=verbClass(x);
    if(label)content.append(el("small","verb-class-tag",label));
  }
  if(showLesson)content.append(el("small","related-meta","Lesson "+titleId(x.lesson)));
  const buttons=el("div","related-actions");
  const learned=Boolean(known[key(x)]);
  const learn=btn(learned?"✓":"○",()=>{
    const next=!known[key(x)];
    mark(x,next);
    learn.textContent=next?"✓":"○";
    learn.classList.toggle("selected",next);
    learn.setAttribute("aria-pressed",String(next));
  },learned?"selected":"");
  learn.setAttribute("aria-label","Mark "+x.romaji+" learned");
  learn.setAttribute("aria-pressed",String(learned));
  buttons.append(audioBtn(x.polite||x.jp),learn);
  cell.append(buttons);
  let expanded=false;
  cell.addEventListener("toggle",()=>{
    if(!cell.open)return;
    if(!expanded){
      expanded=true;
      const examples=vocabularyExampleButton(x);
      if(examples)cell.append(examples);
      const timeVisuals=timeWordVisuals(x);
      if(timeVisuals)cell.append(timeVisuals);
      const forms=vocabularyForms(x);
      if(forms)cell.append(forms);
    }
    requestAnimationFrame(()=>{
      if(!cell.open||!cell.isConnected)return;
      const headerBottom=$("body > header")?.getBoundingClientRect().bottom??0;
      const top=window.scrollY+cell.getBoundingClientRect().top-headerBottom-8;
      window.scrollTo({top:Math.max(0,top),behavior:"instant"});
    });
  });
  return cell;
}
const godanVerbs=new Set("行く 言う 申す 参る 呼ぶ 住む ある 話す 書く 飲む 続く 帰る いらっしゃる いただく 召し上がる 履く 脱ぐ 買う 合う 聞く 読む 分かる".split(" "));
const ichidanVerbs=new Set(["食べる","着る","起きる","見る"]);
const nounTopics=[
  "Food & meals","Drinks","Fruit","Places & travel","Sports","Countries & languages",
  "People & family","School & work","Clothes","Everyday things","Entertainment & interests",
  "Weather","Time & numbers","Activities & events","Other nouns"
];
const nounTopicOverrides=new Map([
  ["Food & meals","ジャム 味 食事 料理 納豆 弁当／お弁当 カレー カレーライス"],
  ["Drinks","飲み物 水 お茶 牛乳 ミルク 紅茶 アイスティー コーヒー アイスコーヒー ジュース 酒／お酒 お酒 日本酒 ビール ワイン 赤ワイン 白ワイン ウイスキー"],
  ["Fruit","果物 りんご いちご"],
  ["Places & travel","場所 行き先 渋谷 新宿 守谷 町 家 部屋"],
  ["Countries & languages","国 お国 日本 日本人 日本語 外国 外国人 外国語 チェコ チェコ人 チェコ語 アメリカ アメリカ人 英語 イギリス 出身 ご出身"],
  ["People & family","名前 お名前 氏名 ニックネーム 私 人 友達 女の人 男の人 女性 男性 社会 うち よそ"],
  ["School & work","学校 教室 クラス クラスメイト 学生 先生 会社員 会社 事務所 同僚 質問"],
  ["Clothes","服 Tシャツ シャツ ズボン スカート 着物 浴衣 靴下 靴 ワンピース"],
  ["Everyday things","テレビ 電話 本"],
  ["Entertainment & interests","映画 ドラマ 音楽 漫画 猫"],
  ["Time & numbers","去年 朝6時 円"],
  ["Activities & events","初詣 こいのぼり 買い物"]
].flatMap(([topic,words])=>words.split(" ").map(word=>[word,topic])));
const calendarSubtopics=[
  "Days of the week","Months","Days of the month","Dates","Time of day","Relative days",
  "Weeks, months & years","Frequency","Birthdays & holidays","Durations","Age","Numbers & counters","Other time words"
];
const verbClassGroups={Godan:"Group 1 · Godan",Ichidan:"Group 2 · Ichidan",Irregular:"Group 3 · Irregular"};
const vocabularyTypes=[
  ["Verbs",[...Object.values(verbClassGroups),"Verb phrases & forms"]],
  ["Adjectives",["I-adjectives","Na-adjectives"]],
  ["Nouns",nounTopics],
  ["Time & numbers",calendarSubtopics],["Adverbs"],["Particles"],["Endings"],["Expressions"],["Other words"]
];
function dictionaryHead(text){
  return (text||"").split(/[（(]| · /)[0].trim();
}
function nounTopic(word){
  const head=dictionaryHead(word.jp);
  const specific=nounTopicOverrides.get(head);
  if(specific)return specific;
  const group=String(word.group||"").toLowerCase();
  if(/^fruit from/.test(group))return "Fruit";
  if(/^language names/.test(group)||/(?:語|出身)$/.test(head))return "Countries & languages";
  if(/^family and weather/.test(group)){
    const [topic]=vocabularyTopic(word);
    return topic==="Weather"?"Weather":"People & family";
  }
  if(/^(?:drinks?\b|textbook extension from l1-4.*飲みます)/.test(group))return "Drinks";
  if(/^clothing vocabulary/.test(group))return "Clothes";
  const [topic]=vocabularyTopic(word);
  switch(topic){
    case "Food & drinks": return "Food & meals";
    case "Time & dates": return "Time & numbers";
    case "Things & shopping": return "Everyday things";
    case "Greetings & introductions": return "People & family";
    case "Activities": return "Activities & events";
    case "Other words": return "Other nouns";
    default: return topic;
  }
}
function isVerb(word){
  return word.type==="verb"||word.type==="suruverb";
}
function verbClass(word){
  const head=dictionaryHead(word.jp);
  if(godanVerbs.has(head))return "Godan";
  if(ichidanVerbs.has(head))return "Ichidan";
  if(word.type==="suruverb"||["する","来る","くる"].includes(head))return "Irregular";
  return "";
}
function vocabularyType(word){
  if(isVerb(word))return ["Verbs",verbClassGroups[verbClass(word)]||"Verb phrases & forms"];
  switch(word.type){
    case "adj": return ["Adjectives","I-adjectives"];
    case "na": return ["Adjectives","Na-adjectives"];
    case "noun":
    case "suru": return ["Nouns",nounTopic(word)];
    case "time": return ["Time & numbers",calendarSubtopic(dictionaryHead(word.jp),String(word.group||"").toLowerCase())];
    case "adv": return ["Adverbs"];
    case "part": return ["Particles"];
    case "end": return ["Endings"];
    case "phrase": return ["Expressions"];
    default: return ["Other words"];
  }
}
function vocabularySection(title,count,open){
  const section=el("details","vocabulary-topic");
  section.open=open;
  const heading=el("summary","vocabulary-topic-heading");
  heading.append(el("strong","",title),el("small","",String(count)));
  section.append(heading);
  return section;
}
function vocabularyGroups(list,items,showMatches,byTopic=false,scope=prefs.scope){
  const singleLesson=scope!=="all";
  const lessonTopics=byTopic?lessonVocabularyTopics[scope]:null;
  let grouping=lessonTopics?[...lessonTopics,"Other words"].map(title=>[title])
    :byTopic?vocabularyTopics:vocabularyTypes;
  if(singleLesson)grouping=[["Verbs"],...grouping.filter(([title])=>title!=="Verbs")];
  const classify=lessonTopics?word=>[lessonTopics.includes(word.group)?word.group:"Other words"]
    :byTopic?vocabularyTopic:vocabularyType;
  const groups=new Map();
  for(const word of items){
    const [type,subtype=type]=singleLesson&&isVerb(word)?["Verbs"]:classify(word);
    if(!groups.has(type))groups.set(type,new Map());
    const subgroups=groups.get(type);
    if(!subgroups.has(subtype))subgroups.set(subtype,[]);
    subgroups.get(subtype).push(word);
  }
  const showLesson=new Set(items.map(word=>word.lesson)).size>1;
  const sections=el("div","vocabulary-groups");
  for(const [title,order] of grouping){
    const subgroups=groups.get(title);
    if(!subgroups)continue;
    const count=[...subgroups.values()].reduce((total,words)=>total+words.length,0);
    const section=vocabularySection(title,count,showMatches);
    for(const subtype of order||[title]){
      const words=subgroups.get(subtype);
      if(!words)continue;
      const grid=el("div","vocabulary-grid");
      for(const word of words)grid.append(compactWordCard(word,{showLesson,showVerbClass:singleLesson}));
      if(order){
        const nested=vocabularySection(subtype,words.length,showMatches);
        nested.classList.add("vocabulary-subgroup");
        nested.append(grid);
        section.append(nested);
      }else section.append(grid);
    }
    sections.append(section);
  }
  list.append(sections);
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
function vocabularyForms(word){
  const headword=dictionaryHead(word.polite||word.jp);
  const forms=wordForms(word).filter(form=>form.jp!==headword);
  if(!forms.length)return null;
  const list=el("section","vocabulary-forms");
  const adjectival=forms[0].plainJp!==undefined;
  list.append(el("h4","vocabulary-forms-title",adjectival?"Adjective forms":"Verb forms"));
  const rows=el("div");
  if(adjectival){
    const control=el("div","adjective-register");
    control.setAttribute("role","group");
    control.setAttribute("aria-label","Adjective form style");
    const buttons=["Polite","Casual"].map((label,index)=>btn(label,()=>{
      for(const [i,button] of buttons.entries()){
        button.classList.toggle("selected",i===index);
        button.setAttribute("aria-pressed",String(i===index));
      }
      drawForms(index===1);
    },index===0?"selected":""));
    buttons.forEach((button,index)=>button.setAttribute("aria-pressed",String(index===0)));
    control.append(...buttons);
    list.append(control);
  }
  list.append(rows);
  drawForms(false);
  function drawForms(casual){
    rows.replaceChildren();
    for(const politeForm of forms){
      const form=casual?{...politeForm,jp:politeForm.plainJp,ro:politeForm.plain,casual:true}:politeForm;
      const item=el("div","vocabulary-form");
      const heading=el("div","vocabulary-form-heading");
      heading.append(el("small","",form.label),studyToken(form.jp,word.type,form.ro));
      item.append(heading);
      const examples=vocabularyExampleButton(word,form);
      if(examples)item.append(examples);
      rows.append(item);
    }
  }
  return list;
}
function exampleSpelling(text){
  return text.trim().replace(/^[「『]+|[。！？、!?.,」』]+$/g,"");
}
function wordExampleSpellings(word){
  const names=new Set([word.jp,word.polite,word.kana]
    .flatMap(text=>dictionaryHead(text).split(/[／/]/)).map(exampleSpelling).filter(Boolean));
  for(const form of wordForms(word)){
    names.add(form.jp);
    if(word.type==="adj"){
      const plain=form.jp.replace(/です$/,"");
      names.add(plain);
      if(plain.endsWith("くない"))names.add(plain.replace(/ない$/,"ありません"));
      if(plain.endsWith("くなかった"))names.add(plain.replace(/なかった$/,"ありませんでした"));
    }
  }
  if(word.type==="na")names.add(dictionaryHead(word.jp)+"な");
  return names;
}
function exampleMatches(tokens,spellings){
  const positions=new Set();
  const maxLength=Math.max(0,...Array.from(spellings,word=>word.length));
  for(let i=0;i<tokens.length;i++){
    let text="";
    for(let j=i;j<tokens.length;j++){
      const part=exampleSpelling(tokens[j][0]);
      if(!part)break;
      text+=part;
      if(text.length>maxLength)break;
      if(spellings.has(text))for(let n=i;n<=j;n++)positions.add(n);
    }
  }
  return positions;
}
const adjectivePractice={
  "大きい":[["家","noun","ie"],"The house is big."],
  "小さい":[["かばん","noun","kaban"],"The bag is small."],
  "高い":[["時計","noun","tokei"],"The watch is expensive."],
  "安い":[["本","noun","hon"],"The book is cheap."],
  "おいしい":[["ラーメン","noun","rāmen"],"The ramen is delicious."],
  "まずい":[["料理","noun","ryōri"],"The food tastes bad."],
  "易しい":[["問題","noun","mondai"],"The question is easy."],
  "難しい":[["日本語","noun","nihongo"],"Japanese is difficult."],
  "暑い":[["今日","time","kyō"],"It is hot today."],
  "寒い":[["今日","time","kyō"],"It is cold today."],
  "長い":[["映画","noun","eiga"],"The film is long."],
  "短い":[["スカート","noun","sukāto"],"The skirt is short."],
  "面白い":[["漫画","noun","manga"],"The manga is interesting."],
  "つまらない":[["映画","noun","eiga"],"The film is boring."],
  "新しい":[["車","noun","kuruma"],"The car is new."],
  "古い":[["家","noun","ie"],"The house is old."],
  "いい":[["天気","noun","tenki"],"The weather is good."],
  "悪い":[["天気","noun","tenki"],"The weather is bad."],
  "静か":[["図書館","noun","toshokan"],"The library is quiet."],
  "にぎやか":[["町","noun","machi"],"The town is lively."],
  "きれい":[["公園","noun","kōen"],"The park is beautiful."],
  "元気":[["猫","noun","neko"],"The cat is well."],
  "お元気":[["お父さん","noun","otōsan"],"Your father is well."],
  "だめ":[["これ","noun","kore"],"This is unacceptable."]
};
const sportsPractice={
  "サッカー":"soccer","野球":"baseball","卓球":"table tennis","相撲":"sumo","クリケット":"cricket",
  "テニス":"tennis","バスケットボール":"basketball","バレーボール":"volleyball","スポーツ":"sports"
};
const objectPractice=[
  [["食べます","verb","tabemasu"],"I eat ",{
    "パン":"bread","ご飯":"rice","寿司":"sushi","すし":"sushi","おすし":"sushi","ラーメン":"ramen","納豆":"natto",
    "カレー":"curry","ピザ":"pizza","野菜":"vegetables","果物":"fruit","肉":"meat","魚":"fish","ケーキ":"cake",
    "りんご":"an apple","リンゴ":"an apple","バナナ":"a banana","いちご":"strawberries","ぶどう":"grapes","みかん":"a mandarin"
  }],
  [["飲みます","verb","nomimasu"],"I drink ",{
    "水":"water","お茶":"tea","紅茶":"black tea","緑茶":"green tea","コーヒー":"coffee","牛乳":"milk",
    "ジュース":"juice","ビール":"beer","ワイン":"wine"
  }]
];
const destinationPractice={
  "学校":"school","会社":"work","家":"my house","公園":"the park","駅":"the station","空港":"the airport",
  "図書館":"the library","本屋":"the bookstore","映画館":"the cinema","スーパー":"the supermarket",
  "デパート":"the department store","レストラン":"a restaurant","喫茶店":"a café","病院":"the hospital",
  "銀行":"the bank","郵便局":"the post office"
};
function practiceWordExample(word){
  const jp=dictionaryHead(word.jp), ro=word.romaji.trim();
  if(!jp||!ro||/[／/]/.test(jp+ro))return null;
  const target=[jp,word.type,ro];
  const ending=["です","end","desu"], wa=["は","part","wa"];
  const today=["今日","time","kyō"];
  if(Object.hasOwn(adjectivePractice,jp)){
    const [subject,en]=adjectivePractice[jp];
    return {tokens:[subject,wa,target,ending],en};
  }
  if(Object.hasOwn(sportsPractice,jp)){
    return {tokens:[target,["が","part","ga"],["好き","na","suki"],ending],en:"I like "+sportsPractice[jp]+"."};
  }
  for(const [verb,translation,objects] of objectPractice){
    if(Object.hasOwn(objects,jp)){
      return {tokens:[target,["を","part","o"],verb],en:translation+objects[jp]+"."};
    }
  }
  if(Object.hasOwn(destinationPractice,jp)){
    return {tokens:[target,["へ","part","e"],["行きます","verb","ikimasu"]],en:"I go to "+destinationPractice[jp]+"."};
  }
  if(word.type!=="time")return null;
  if(/^[月火水木金土日]曜日$/.test(jp)){
    const day=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]["月火水木金土日".indexOf(jp[0])];
    return {tokens:[today,wa,target,ending],en:"Today is "+day+"."};
  }
  if(/^\d+月\d+日$/.test(jp)){
    return {tokens:[["誕生日","noun","tanjōbi"],wa,target,ending],en:"My birthday is "+word.en.replace(/[.!?]$/,"")+"."};
  }
  if(/^\d+日$/.test(jp)){
    const day=Number(jp.slice(0,-1));
    const suffix=day>=11&&day<=13?"th":({1:"st",2:"nd",3:"rd"}[day%10]||"th");
    return {tokens:[today,wa,target,ending],en:"Today is the "+day+suffix+"."};
  }
  const months=["January","February","March","April","May","June","July","August","September","October","November","December"];
  const month=jp.match(/^(\d+)月$/);
  if(month&&months[Number(month[1])-1]){
    return {tokens:[["今","time","ima"],wa,target,ending],en:"It is "+months[Number(month[1])-1]+" now."};
  }
  return null;
}
const practiceParticleReadings={"へ":"e","を":"o","と":"to","に":"ni","が":"ga","で":"de"};
const shimasuPracticeContexts=[
  [["宿題","noun","shukudai"],"を","do my homework","did my homework", "do our homework"],
  [["運動","suru","undō"],"を","exercise","exercised"],
  [["掃除","suru","sōji"],"を","do some cleaning","did some cleaning"],
  [["仕事","suru","shigoto"],"を","do some work","did some work"],
  [["練習","suru","renshū"],"を","practice","practiced"]
];
const verbPracticeContexts={
  "します":shimasuPracticeContexts[0],
  "行きます":[["学校","noun","gakkō"],"へ","go to school","went to school"],
  "来ます":[["日本","noun","nihon"],"へ","come to Japan","came to Japan"],
  "言います":[["ありがとう","phrase","arigatō"],"と","say thank you","said thank you"],
  "申します":[["ヤルダ","noun","Yaruda"],"と","give my name as Jarda","gave my name as Jarda",false],
  "参ります":[["会社","noun","kaisha"],"へ","go to work","went to work",false],
  "呼びます":[["友達","noun","tomodachi"],"を","call a friend","called a friend"],
  "住みます":[["守谷","noun","Moriya"],"に","live in Moriya","lived in Moriya"],
  "食べます":[["寿司","noun","sushi"],"を","eat sushi","ate sushi"],
  "飲みます":[["お茶","noun","ocha"],"を","drink tea","drank tea"],
  "話します":[["日本語","noun","nihongo"],"を","speak Japanese","spoke Japanese"],
  "書きます":[["名前","noun","namae"],"を","write my name","wrote my name"],
  "帰ります":[["家","noun","ie"],"に","go home","went home"],
  "いただきます":[["お茶","noun","ocha"],"を","have some tea","had some tea",false],
  "着ます":[["シャツ","noun","shatsu"],"を","put on a shirt","put on a shirt"],
  "履きます":[["靴","noun","kutsu"],"を","put on shoes","put on shoes"],
  "脱ぎます":[["靴","noun","kutsu"],"を","take off my shoes","took off my shoes"],
  "買います":[["本","noun","hon"],"を","buy a book","bought a book"],
  "起きます":[["朝6時","time","asa roku-ji"],"に","get up at six in the morning","got up at six in the morning"],
  "見ます":[["映画","noun","eiga"],"を","watch a film","watched a film"],
  "聞きます":[["音楽","noun","ongaku"],"を","listen to music","listened to music"],
  "読みます":[["本","noun","hon"],"を","read a book","read a book"],
  "分かります":[["日本語","noun","nihongo"],"が","understand Japanese","understood Japanese",false],
  "勉強します":[["日本語","noun","nihongo"],"を","study Japanese","studied Japanese"],
  "掃除します":[["家","noun","ie"],"で","do some cleaning at home","did some cleaning at home"],
  "買い物します":[["スーパー","noun","sūpā"],"で","shop at the supermarket","shopped at the supermarket"],
  "料理します":[["家","noun","ie"],"で","cook at home","cooked at home"],
  "食事します":[["レストラン","noun","resutoran"],"で","eat at a restaurant","ate at a restaurant"],
  "仕事します":[["家","noun","ie"],"で","work from home","worked from home"]
};
function practiceFormExample(word,form,context=verbPracticeContexts[dictionaryHead(word.polite)]){
  const target=[form.jp,word.type,form.ro];
  const adjective=adjectivePractice[dictionaryHead(word.jp)];
  if(adjective&&["adj","na"].includes(word.type)){
    const [subject,present]=adjective;
    const change={Negative:"is not",Past:"was","Past negative":"was not"}[form.label];
    return {tokens:[subject,["は","part","wa"],target],en:change?present.replace(/\bis\b/,change):present};
  }
  if(word.type==="na"&&["好き","大好き","嫌い","大嫌い"].includes(dictionaryHead(word.jp))){
    const [base,past]={
      "好き":["like","liked"],"大好き":["love","loved"],
      "嫌い":["dislike","disliked"],"大嫌い":["really dislike","really disliked"]
    }[dictionaryHead(word.jp)];
    const predicate={Present:base,Negative:"don't "+base,Past:past,"Past negative":"didn't "+base}[form.label];
    if(predicate)return {tokens:[["納豆","noun","nattō"],["が","part","ga"],target],en:"I "+predicate+" natto."};
  }
  if(!context)return null;
  const [noun,particle,base,past,suggestion=true]=context;
  if(form.label==="Suggestion"&&!suggestion)return null;
  const passage={
    "Present / future":"I "+base,
    Negative:"I don't "+base,
    Past:"I "+past,
    "Past negative":"I didn't "+base,
    Suggestion:"Let's "+(typeof suggestion==="string"?suggestion:base)
  }[form.label];
  const reading=practiceParticleReadings[particle];
  return passage&&reading?{tokens:[noun,[particle,"part",reading],target],en:passage+"."}:null;
}
function practiceFormExamples(word,form){
  if(isVerb(word)&&dictionaryHead(word.polite)==="します"){
    return shimasuPracticeContexts.map(context=>practiceFormExample(word,form,context)).filter(Boolean);
  }
  const example=practiceFormExample(word,form);
  if(!example)return [];
  const examples=[example];
  if(dictionaryHead(word.jp)==="大きい"){
    const predicate={Present:"is big",Negative:"isn't big",Past:"was big","Past negative":"wasn't big"}[form.label];
    if(predicate){
      for(const [jp,ro,en] of [
        ["犬","inu","The dog"],["車","kuruma","The car"],
        ["かばん","kaban","The bag"],["部屋","heya","The room"]
      ]){
        examples.push({tokens:[[jp,"noun",ro],...example.tokens.slice(1)],en:en+" "+predicate+"."});
      }
    }
  }
  const adjective=adjectivePractice[dictionaryHead(word.jp)];
  if(adjective&&["adj","na"].includes(word.type)&&adjective[1].startsWith("The ")){
    for(const [jp,ro,en] of [["この","kono","This"],["その","sono","That"]]){
      examples.push({tokens:[[jp,"phrase",ro],...example.tokens],en:example.en.replace(/^The /,en+" ")});
    }
  }
  if(["verb","suruverb"].includes(word.type)&&dictionaryHead(word.polite)!=="分かります"){
    const time=form.label.startsWith("Past")?
      [["昨日","time","kinō","Yesterday"],["先週","time","senshū","Last week"]]:
      [["明日","time","ashita","Tomorrow"],["来週","time","raishū","Next week"]];
    for(const [jp,type,ro,en] of time){
      examples.push({tokens:[[jp,type,ro],...example.tokens],en:en+", "+example.en.replace(/^Let's /,"let's ")});
    }
  }
  return examples;
}
function formExampleTokens(sentence,form){
  const readings=sentenceReadings(sentence,form);
  if(!readings)return sentence.tokens;
  return sentence.tokens.flatMap(([jp,type],index)=>{
    const ro=readings[index];
    if(jp===form.jp&&["adj","na"].includes(type)&&jp.endsWith("です")&&ro.endsWith(" desu")){
      return [[jp.slice(0,-2),type,ro.slice(0,-5)],["です","end","desu"]];
    }
    return [[jp,type,ro]];
  });
}
function vocabularyExamples(word,form=null){
  const spellings=form?new Set([form.jp]):wordExampleSpellings(word);
  const headwords=new Set([form?.jp||word.polite||word.jp]
    .flatMap(value=>dictionaryHead(value).split(/[／/]/)).map(exampleSpelling).filter(Boolean));
  const limit=5;
  const order=[...lessons].sort((a,b)=>Number(b.id===word.lesson)-Number(a.id===word.lesson));
  const result=[];
  const variants=[];
  const seen=new Set();
  for(const lesson of order){
    for(const sentence of lesson.sentences){
      const key=sentenceText(sentence).replace(/[。！？、!?.,]/g,"");
      if(seen.has(key)||(form?.casual&&!exampleSpelling(sentenceText(sentence)).endsWith(form.jp)))continue;
      const matches=exampleMatches(sentence.tokens,spellings);
      if(!matches.size)continue;
      seen.add(key);
      const entry={sentence,matches,lesson:lesson.id};
      if(exampleMatches(sentence.tokens,headwords).size)result.push(entry);
      else if(variants.length<limit)variants.push(entry);
      if(result.length===limit)return result;
    }
  }
  result.push(...variants.slice(0,limit-result.length));
  if(result.length===limit)return result;
  const practice=form?practiceFormExamples(word,form):[
    practiceWordExample(word),...wordForms(word).flatMap(candidate=>
      dictionaryHead(word.polite)==="します"?practiceFormExamples(word,candidate):[practiceFormExample(word,candidate)])
  ];
  for(const sentence of practice){
    if(!sentence)continue;
    const key=sentenceText(sentence).replace(/[。！？、!?.,]/g,"");
    if(seen.has(key))continue;
    const matches=exampleMatches(sentence.tokens,spellings);
    if(!matches.size)continue;
    seen.add(key);
    sentence.romaji=sentence.tokens.map(token=>token[2]).join(" ");
    result.push({sentence,matches});
    if(result.length===limit)break;
  }
  return result;
}
function closeInlineExample(){
  const example=main.querySelector(".inline-example:not([hidden])");
  if(!example)return;
  example.hidden=true;
  example.previousElementSibling.setAttribute("aria-expanded","false");
}
function syncExampleButton(button){
  if(prefs.exampleMode==="inline"){
    button.removeAttribute("aria-haspopup");
    button.setAttribute("aria-expanded","false");
  }else{
    button.removeAttribute("aria-expanded");
    button.setAttribute("aria-haspopup","dialog");
  }
}
function exampleModeControl(){
  const group=el("div","example-mode");
  group.setAttribute("role","group");
  group.setAttribute("aria-label","Example layout");
  const modes=[["inline","2","Version 2: Wide sentence"],["sheet","5","Version 5: Bottom panel"]];
  const buttons=modes.map(([mode,number,label])=>{
    const button=btn(number,()=>{
      if(prefs.exampleMode===mode)return;
      closeInlineExample();
      prefs.exampleMode=mode;
      storePrefs();
      updateButtons();
      for(const trigger of main.querySelectorAll(".example-trigger"))syncExampleButton(trigger);
    });
    button.title=label;
    button.setAttribute("aria-label",label);
    return button;
  });
  function updateButtons(){
    buttons.forEach((button,index)=>{
      const selected=modes[index][0]===prefs.exampleMode;
      button.classList.toggle("selected",selected);
      button.setAttribute("aria-pressed",String(selected));
    });
  }
  updateButtons();
  group.append(...buttons);
  return group;
}
function vocabularyExampleButton(word,form=null){
  const examples=vocabularyExamples(word,form);
  if(!examples.length)return null;
  let index=0;
  let inline=null,showInlineExample=null;
  const trigger=btn("Example",()=>{
    if(prefs.exampleMode!=="inline"){openSheet();return;}
    const wasOpen=inline&&!inline.hidden;
    closeInlineExample();
    if(wasOpen)return;
    if(!inline){
      inline=el("div","inline-example example-content");
      showInlineExample=appendExamples(inline);
      trigger.after(inline);
    }
    showInlineExample();
    inline.hidden=false;
    trigger.setAttribute("aria-expanded","true");
  },"example-trigger");
  syncExampleButton(trigger);
  function openSheet(){
    const sheet=el("dialog","example-sheet");
    const title=el("h2","",prefs.romaji?(form?.ro||word.romaji):(form?.jp||dictionaryHead(word.polite||word.jp)));
    title.id="example-sheet-title";
    sheet.setAttribute("aria-labelledby",title.id);
    const close=btn("Close",()=>sheet.close(),"example-close");
    close.autofocus=true;
    const content=add(el("div","example-sheet-content example-content"),add(el("div","example-sheet-heading"),title,close));
    appendExamples(content);
    sheet.append(content);
    sheet.addEventListener("click",event=>{
      if(event.target===sheet)sheet.close();
    });
    sheet.addEventListener("close",()=>{
      sheet.remove();
      trigger.focus({preventScroll:true});
    },{once:true});
    document.body.append(sheet);
    sheet.showModal();
  }
  function appendExamples(content){
    const count=el("small","example-count");
    count.setAttribute("aria-live","polite");
    const block=el("div","word-example");
    const source=el("small","word-example-source");
    const listen=btn("▶",()=>audio(sentenceText(examples[index].sentence)));
    listen.setAttribute("aria-label","Listen to this example in Japanese");
    const controls=el("div","word-example-controls");
    controls.append(listen);
    if(examples.length>1)controls.append(btn("Next example",()=>{
      index=(index+1)%examples.length;
      showExample();
    },"next-example"));
    function showExample(){
      const {sentence,matches,lesson}=examples[index];
      const tokens=form?formExampleTokens(sentence,form):sentence.tokens;
      const highlighted=form?exampleMatches(tokens,new Set([form.jp])):matches;
      block.replaceChildren(sentenceLine({...sentence,tokens},highlighted),para(sentence.en));
      source.textContent=lesson?"Lesson "+titleId(lesson):"Practice example";
      count.textContent=examples.length>1?(index+1)+" / "+examples.length:"";
    }
    showExample();
    content.append(count,block,source,controls);
    return showExample;
  }
  return trigger;
}
const vocabularyTopics=[
  ["Time & dates",calendarSubtopics],
  ...["Sports","Food & drinks","Things & shopping","Places & travel","People & family",
    "Greetings & introductions","Weather","Activities","Other words"].map(title=>[title])
];
function calendarSubtopic(head,group){
  if(/^(?:\d+|何)月(?:\d+|何)日$/.test(head)||group==="dates")return "Dates";
  if(/曜日$|^(?:平日|週末|土日|祝日|連休)$/.test(head))return "Days of the week";
  if(/^(?:\d+|何)月$/.test(head)||group==="months")return "Months";
  if(/^(?:\d+|何)日$/.test(head)||group==="days of the month")return "Days of the month";
  if(/歳$|^おいくつ$/.test(head)||group==="age")return "Age";
  if(/^(?:朝|昼|晩|夜|午前|午後|今朝|今晩|ゆうべ|何時)$/.test(head)||/\d時/.test(head))return "Time of day";
  if(/^(?:一昨日|昨日|今日|明日|明後日|いつ)$/.test(head))return "Relative days";
  if(/^毎/.test(head))return "Frequency";
  if(/^(?:先々?|今|来|再来|一昨|昨|去)(?:週|月|年)$/.test(head))return "Weeks, months & years";
  if(/^(?:誕生日|お誕生日|ひな祭り|こどもの日|クリスマス|大晦日|元日)$/.test(head))return "Birthdays & holidays";
  if(/^(?:年|か月|ヶ月|月間|週間)$/.test(head))return "Durations";
  if(/^\d+$|人$|^円$/.test(head)||/number practice/.test(group))return "Numbers & counters";
  return "Other time words";
}
const dayTimeline=[
  ["朝","asa","Morning","🌅"],["昼","hiru","Midday","☀️"],
  ["午後","gogo","Afternoon","🌤️"],["晩","ban","Evening","🌇"],["夜","yoru","Night","🌙"]
];
const relativeDayTimeline=[
  ["一昨日","ototoi","Day before yesterday"],["昨日","kinō","Yesterday"],
  ["今日","kyō","Today"],["明日","ashita","Tomorrow"],
  ["明後日","asatte","Day after tomorrow"],
  ["一週間後","isshūkan go","In a week"],["一か月後","ikkagetsu go","In a month"]
];
const weekTimeline=[
  ["月曜日","getsuyōbi","Mon"],["火曜日","kayōbi","Tue"],["水曜日","suiyōbi","Wed"],
  ["木曜日","mokuyōbi","Thu"],["金曜日","kin’yōbi","Fri"],["土曜日","doyōbi","Sat"],["日曜日","nichiyōbi","Sun"]
];
function timeDiagram(title,steps,active,layout){
  const diagram=el("section","time-diagram");
  const list=el("ol","time-diagram-steps "+layout);
  for(const [jp,reading,label,icon] of steps){
    const button=btn("",()=>audio(jp),"time-diagram-step");
    button.setAttribute("aria-label",reading+" · "+label+" · Listen");
    button.title=reading+" · "+label;
    if(jp===active)button.setAttribute("aria-current","true");
    if(icon)button.append(el("span","time-diagram-icon",icon));
    if(layout.startsWith("calendar"))button.append(el("strong","",label));
    else button.append(el("strong","",prefs.romaji?reading:jp),el("small","",label));
    list.append(add(el("li"),button));
  }
  return add(diagram,el("h4","",title),list);
}
function calendarDiagramSteps(suffix,max){
  const readings=new Map();
  for(const lesson of lessons){
    for(const word of lesson.words){
      const jp=dictionaryHead(word.jp);
      if(!readings.has(jp))readings.set(jp,word.romaji);
    }
  }
  return Array.from({length:max},(_,i)=>{
    const label=String(i+1), jp=label+suffix;
    return [jp,readings.get(jp)||jp,label];
  });
}
function timeWordVisuals(word){
  if(word.type!=="time")return null;
  const head=dictionaryHead(word.jp);
  const group=calendarSubtopic(head,String(word.group||"").toLowerCase());
  const visuals=el("div","time-visuals");
  if(head==="今日"||group==="Time of day"||["毎朝","毎晩"].includes(head)){
    const part={今朝:"朝",毎朝:"朝",午前:"朝",今晩:"晩",毎晩:"晩",ゆうべ:"晩"}[head]||head;
    visuals.append(timeDiagram("Parts of the day",dayTimeline,part,"day"));
  }
  if(group==="Relative days"||["来週","来月"].includes(head)){
    visuals.append(timeDiagram("Relative days & future dates",relativeDayTimeline,head,"relative"));
  }
  if(group==="Days of the week")visuals.append(timeDiagram("Days of the week",weekTimeline,head,"week"));
  const date=head.match(/^(\d+月)(\d+日)$/);
  if(group==="Months"||date)visuals.append(timeDiagram("Months of the year",calendarDiagramSteps("月",12),date?.[1]||head,"calendar months"));
  if(group==="Days of the month"||date)visuals.append(timeDiagram("Days of the month",calendarDiagramSteps("日",31),date?.[2]||head,"calendar"));
  return visuals.childElementCount?visuals:null;
}
const sportWords=new Set(["スポーツ","サッカー","野球","卓球","相撲","クリケット","テニス","バスケットボール","バレーボール"]);
function vocabularyTopic(word){
  const head=dictionaryHead(word.jp);
  const group=String(word.group||"").toLowerCase(), meaning=word.en.toLowerCase();
  if(sportWords.has(head)||/^(?:sports?|soccer|football|baseball|table tennis|sumo|cricket|tennis|basketball|volleyball)\b/.test(meaning))return ["Sports"];
  if(word.type==="time"||/pink striped|^time words|^days of|^months$|^dates$|^number practice|^extra number|^age$/.test(group))return ["Time & dates",calendarSubtopic(head,group)];
  if(/^(?:family|mother|father|parents?|older (?:brother|sister)|younger (?:brother|sister)|wife|husband|children?|son|daughter|siblings?|grandm(?:other|a)|grandfather|grandpa)\b/.test(meaning))return ["People & family"];
  if(/^(?:sunny|cloudy|rain|snow|weather|clear weather|cold weather|hot weather)\b/.test(meaning))return ["Weather"];
  if(/^(?:foods to|more food|textbook extension from l1-4|new items and foods|meals and food|drinks from|food and mealtime|food and drink words|fruit from)/.test(group)||
     /^(?:food|rice|bread|tea|coffee|milk|juice|water|beer|wine|sushi|ramen|natto|cake|fruit|vegetables?)\b/.test(meaning))return ["Food & drinks"];
  if(/^(?:destinations|related destinations|places around town|more places|use a yellow place card)/.test(group)||
     /^(?:school|classroom|station|train station|airport|park|restaurant|department store|supermarket|bookstore|library|hospital|cinema|café|hotel|home)\b/.test(meaning))return ["Places & travel"];
  if(/^greetings|^introductions$/.test(group)||/^(?:hello|good morning|good evening|thank you|nice to meet you|thanks to you|my name|name|nickname)\b/.test(meaning))return ["Greetings & introductions"];
  if(/^people and groups/.test(group))return ["People & family"];
  if(/^clothing vocabulary/.test(group)||/^(?:clothes|shirt|t-shirt|shoes?|trousers|pants|socks?|bag|pen|book|notebook|desk|chair|money|wallet|camera|watch|phone|umbrella)\b/.test(meaning))return ["Things & shopping"];
  if(word.type==="verb"||word.type==="suruverb"||word.type==="suru")return ["Activities"];
  if(word.type==="noun"&&/^things to buy|^things and places/.test(group))return ["Things & shopping"];
  return ["Other words"];
}
function drawList(kind){
  const list=$("#list");
  if(!list)return;
  const isVocabulary=kind==="words";
  const query=normalize(search.trim());
  const items=entries(kind).filter(item=>{
    const japanese=isVocabulary?[item.jp,item.polite,item.kana].join(" "):sentenceText(item);
    if(normalize(japanese+" "+item.romaji+" "+item.en).includes(query))return true;
    return isVocabulary&&wordForms(item).some(form=>
      [form.jp,form.ro,form.plain,form.plainJp].some(value=>normalize(value).replace(/\s+/g,"").includes(query.replace(/\s+/g,"")))
    );
  });
  list.replaceChildren(para(items.length+" "+(isVocabulary?"vocabulary items":"sentences"),"muted"));
  if(!items.length){
    list.append(para(lessons.length?"No matching items.":"Import your lesson pack first.","muted"));
    return;
  }
  if(isVocabulary){
    if(vocabularyMode()!=="list"){
      vocabularyGroups(list,items,Boolean(query),vocabularyMode()==="topic");
    }else{
      const rows=el("div","vocabulary-grid vocabulary-list");
      for(const word of items)rows.append(compactWordCard(word,{showLesson:true,showVerbClass:prefs.scope!=="all"}));
      list.append(rows);
    }
    return;
  }
  for(const item of items){
    const content=card(row(
      el("small","","Lesson "+titleId(item.lesson)+(item.page?" · PDF p."+item.page:"")),
      btn(known[key(item)]?"✓ Learned":"○ Study",()=>toggle(item),known[key(item)]?"selected":"")
    ),sentenceLine(item));
    if(prefs.english)content.append(para(item.en));
    content.append(btn("▶ Listen",()=>audio(sentenceText(item))));
    list.append(content);
  }
}
function study(kind){header(kind==="words"?"Vocabulary":"Sentences",kind==="words"?"Tap a word for example sentences, forms and audio.":"Read the word shapes from left to right.");main.append(listControls(kind));if(kind==="sentences")main.append(legend());let d=el("div");d.id="list";main.append(d);drawList(kind)}
function resetDeck(){deck=shuffle(entries(prefs.practiceType).filter(x=>!prefs.onlyNew||!known[key(x)]));index=0;flipped=false;selected=-1;score=0;attempts=0;prepareChoices()}
function prepareChoices(){let x=deck[index];if(!x){choices=[];return}let field=prefs.direction==="jp"?"en":"jp",correct=field==="en"?x.en:(x.kind==="sentences"?sentenceText(x):x.jp);let pool=entries(prefs.practiceType,lessons),seen=new Set([correct]),wrong=[];for(const item of shuffle(pool)){let val=field==="en"?item.en:(item.kind==="sentences"?sentenceText(item):item.jp);if(seen.has(val))continue;seen.add(val);wrong.push({label:val,correct:false,item});if(wrong.length>=3)break}choices=shuffle([{label:correct,correct:true,item:x},...wrong]);selected=-1}
function nextCard(markValue){let x=deck[index];if(x&&typeof markValue==="boolean")mark(x,markValue);index++;flipped=false;prepareChoices();render()}
function promptNode(x){if(prefs.direction==="en")return el("div","jp-large",x.en);return x.kind==="sentences"?sentenceLine(x):wordCard(x)}
function answerNode(x){let d=el("div","stack");if(prefs.direction==="jp")d.append(el("strong","",x.en));else d.append(x.kind==="sentences"?sentenceLine(x):wordCard(x));if(x.polite)d.append(para("Polite: "+x.polite,"muted"));return d}
function practice(){header("Practice","Choose a lesson or review the entire course.");main.append(btn("Sentence Builder →",()=>nav("builder"),"primary full"),btn("Fill in the blanks",()=>nav("blanks"),"full"));main.append(scopeControl());let settings=el("div","stack");for(const [k,opts] of [["practiceType",[["words","Words"],["sentences","Sentences"]]],["mode",[["flash","Flashcards"],["quiz","Multiple choice"]]],["direction",[["jp","Japanese → English"],["en","English → Japanese"]]]]){let c=el("div","actionrow");for(const [v,t] of opts)c.append(btn(t,()=>{prefs[k]=v;storePrefs();resetDeck();render()},prefs[k]===v?"selected":""));settings.append(c)}settings.append(btn(prefs.onlyNew?"✓ Unlearned only":"All items",()=>{prefs.onlyNew=!prefs.onlyNew;storePrefs();resetDeck();render()},prefs.onlyNew?"selected":""));main.append(settings);if(!deck.length){main.append(card(para("No items for this selection."),btn("Study all items",()=>{prefs.onlyNew=false;storePrefs();resetDeck();render()})));return}if(index>=deck.length){main.append(card(el("h2","","Session complete"),para(prefs.mode==="quiz"?score+" correct out of "+attempts+" questions.":"You reviewed "+deck.length+" items."),btn("Shuffle and repeat",()=>{resetDeck();render()},"primary full")));return}let x=deck[index];main.append(card(row(el("small","",String(index+1)+" / "+deck.length),el("small","","Lesson "+titleId(x.lesson))),bar(index,deck.length)));if(prefs.mode==="flash"){let f=card();f.classList.add("flash");f.append(promptNode(x));if(flipped)f.append(answerNode(x));else f.append(btn("Reveal answer",()=>{flipped=true;render()},"primary"));f.append(audioBtn(x.polite|| (x.kind==="sentences"?sentenceText(x):x.jp)));main.append(f,actions(btn("Study again",()=>nextCard(false)),btn("✓ I know it",()=>nextCard(true),"primary")),actions(btn("‹ Previous",()=>{if(index>0){index--;flipped=false;prepareChoices();render()}}),btn("Skip ›",()=>nextCard())))}else{let f=card(promptNode(x));for(let i=0;i<choices.length;i++){let c=choices[i],b=btn(prefs.direction==="en"&&prefs.romaji?(c.item.romaji||c.label)+" · "+c.label:c.label,()=>{if(selected>=0)return;selected=i;attempts++;if(c.correct){score++;mark(x,true)}else mark(x,false);render()},"choice"+(selected>=0?(c.correct?" good":i===selected?" bad":""):""));b.disabled=selected>=0;f.append(b)}if(selected>=0){f.append(para(choices[selected].correct?"Correct!":"Not quite. Here is the answer."),answerNode(x),btn("Next question",()=>nextCard(),"primary full"))}main.append(f,para(score+" correct / "+attempts+" answered","muted"))}}

let blankScope=load("nb.blankScope","all"),blankMode=load("nb.blankMode","choice"),blankDeck=[],blankIndex=0,blankScore=0,blankAttempts=0,blankResult=null,blankOptions=[],blankInput="";
function blankLessons(){if(blankScope==="all")return lessons;const [mode,id]=blankScope.split(":");return lessons.filter(l=>mode==="through"?l.id<=Number(id):l.id===Number(id))}
const blankNorm=s=>normalize(s).replace(/[\s'’.,!?。！？、-]/g,"");
function blankReading(t){return t[2]||""}
function resetBlanks(){const ls=blankLessons();blankDeck=shuffle(ls.flatMap(l=>l.sentences.flatMap(s=>s.tokens.every(t=>blankReading(t))?s.tokens.map((t,i)=>({s,i,t,lesson:l.id})).filter(x=>x.t[1]!=="part"&&x.t[1]!=="end"):[])));blankIndex=blankScore=blankAttempts=0;prepareBlank()}
function prepareBlank(){blankResult=null;blankInput="";blankOptions=[];const q=blankDeck[blankIndex];if(!q)return;const pool=blankLessons().flatMap(l=>[...l.words.map(w=>[w.jp,w.type,w.romaji]),...l.sentences.flatMap(s=>s.tokens)]).filter(t=>t[2]&&t[1]!=="part"&&t[1]!=="end");const correct=blankReading(q.t),seen=new Set([blankNorm(correct)]);let wrong=[];for(const t of [...shuffle(pool.filter(t=>t[1]===q.t[1])),...shuffle(pool)]){const k=blankNorm(t[2]);if(!k||seen.has(k))continue;seen.add(k);wrong.push(t);if(wrong.length===3)break}blankOptions=shuffle([q.t,...wrong])}
function blankToken(t,hidden){if(!hidden){const shape=studyToken(t[0],t[1],t[2]);return shape}const shape=token(t[0],t[1]);shape.replaceChildren(document.createTextNode("＿＿＿"));shape.classList.add("blank-shape");return add(el("span","token-pair"),shape,el("span","token-jp","?"))}
function checkBlank(value){if(blankResult!==null||!value.trim())return;const q=blankDeck[blankIndex];blankInput=value;blankResult=blankNorm(value)===blankNorm(q.t[2]);blankAttempts++;if(blankResult)blankScore++;save("nb.blankStats",{attempts:(load("nb.blankStats",{}).attempts||0)+1,correct:(load("nb.blankStats",{}).correct||0)+(blankResult?1:0)});render()}
function fillBlanks(){header("Fill in the blanks","Complete the colored sentence with the missing word.");let sel=el("select","full");sel.setAttribute("aria-label","Lessons for fill in the blanks");for(const [v,t] of [["all","All lessons"],...lessons.flatMap(l=>[["only:"+l.id,"Lesson "+titleId(l.id)+" only · "+l.title],["through:"+l.id,"Lessons 01–"+titleId(l.id)+" · cumulative"]])]){let o=el("option","",t);o.value=v;sel.append(o)}sel.value=blankScope;sel.onchange=()=>{blankScope=sel.value;save("nb.blankScope",blankScope);resetBlanks();render()};main.append(sel,actions(...[["choice","Word bank"],["type","Type romaji"]].map(([v,t])=>btn(t,()=>{blankMode=v;save("nb.blankMode",v);prepareBlank();render()},blankMode===v?"selected":""))));if(!blankDeck.length){main.append(card(para("No aligned sentence cards in this selection yet."),btn("Start again",()=>{resetBlanks();render()})));return}if(blankIndex>=blankDeck.length){main.append(card(el("h2","","Session complete"),para(blankScore+" / "+blankAttempts+" correct"),btn("Practice again",()=>{resetBlanks();render()},"primary full")));return}const q=blankDeck[blankIndex];main.append(card(row(el("small","","Question "+(blankIndex+1)+" / "+blankDeck.length),el("small","","Lesson "+titleId(q.lesson))),bar(blankIndex,blankDeck.length),para(blankScore+" correct / "+blankAttempts+" answered","muted")));let line=el("div","cardline blank-line");q.s.tokens.forEach((t,i)=>line.append(blankToken(t,i===q.i&&blankResult===null)));let question=card(el("small","","Complete the sentence"),line,para(q.s.en,"blank-english"));if(blankResult===null){if(blankMode==="choice"){let bank=el("div","blank-bank");for(const t of blankOptions){let b=btn("",()=>checkBlank(t[2]),"blank-option");b.append(token(t[2],t[1]));bank.append(b)}question.append(el("small","","Choose a word"),bank)}else{let form=el("form","stack"),inp=el("input","blank-input");inp.placeholder="Type missing romaji";inp.autocomplete="off";inp.autocapitalize="none";inp.spellcheck=false;inp.required=true;let submit=el("button","primary full","Check answer");submit.type="submit";form.append(inp,submit);form.onsubmit=e=>{e.preventDefault();checkBlank(inp.value)};question.append(form)}}else{question.append(para(blankResult?"Correct!":"Not quite. Correct answer: "+q.t[2],blankResult?"blank-correct":"blank-wrong"),btn("▶ Listen",()=>audio(sentenceText(q.s))),btn("Next question",()=>{blankIndex++;prepareBlank();render()},"primary full"))}main.append(question,btn("Skip question",()=>{blankIndex++;prepareBlank();render()},"full"),para("Words and answer choices come only from the selected lessons. The English translation stays visible.","muted"))}


let builderScope=load("nb.builderScope","all"),builderCards=load("nb.builderCards",[]),builderType="",builderEdit=-1,builderResult="";
const particleMeanings={"は":"topic","が":"subject / focus","を":"object","へ":"to / toward","に":"to / at / on","で":"at / by","の":"of / possessive","と":"and / with","も":"also","か":"question","から":"from","まで":"until","な":"adjective linker","ね":"right?","よ":"emphasis","くて":"and","て":"and then"};
const endingMeanings={"です":"am / is / are","でした":"was / were","じゃありません":"am / is / are not","じゃありませんでした":"was / were not","ではありません":"am / is / are not","ではありませんでした":"was / were not"};
const verbGloss={"行き":"go","来":"come","食べ":"eat","飲み":"drink","買い":"buy","着":"wear","履き":"put on","脱ぎ":"take off","話し":"speak","書き":"write","読み":"read","見":"watch","聞き":"listen to","分かり":"understand","帰り":"return","参り":"go","住み":"live","起き":"get up","勉強し":"study","料理し":"cook","食事し":"eat","買い物し":"shop","掃除し":"clean","し":"do"};
const pastGloss={go:"went",come:"came",eat:"ate",drink:"drank",buy:"bought",wear:"wore","put on":"put on","take off":"took off",speak:"spoke",write:"wrote",read:"read",watch:"watched","listen to":"listened to",understand:"understood",return:"returned",live:"lived","get up":"got up",study:"studied",cook:"cooked",shop:"shopped",clean:"cleaned",do:"did"};
function builderLessons(){if(builderScope==="all")return lessons;let [mode,id]=builderScope.split(":");return lessons.filter(l=>mode==="through"?l.id<=Number(id):l.id===Number(id))}
function builderPool(){let map=new Map();const clean=s=>String(s||"").split("（")[0].split(" · ")[0].trim();const put=w=>{if(!w.jp||!w.ro||!labels[w.type])return;let k=w.type+":"+w.jp;if(!map.has(k)||(!map.get(k).en&&w.en))map.set(k,w)};for(let l of builderLessons()){for(let w of l.words){let jp=clean(w.polite||w.jp);if(!jp||jp.includes("／")||jp.includes("/"))continue;put({jp,ro:w.romaji,type:w.type,en:w.en,lesson:l.id})}for(let s of l.sentences)for(let t of s.tokens){let jp=t[0],type=t[1],ro=t[2];if(!ro)continue;let en=type==="part"?particleMeanings[jp]:type==="end"?endingMeanings[jp]:"";put({jp,ro,type,en:en||"",lesson:l.id})}}return [...map.values()]}
function builderSave(){save("nb.builderCards",builderCards);builderResult=""}
const actionObjects = {
  eat: new Set("ラーメン スパゲティー パスタ ピザ ハンバーガー すし おすし 寿司 魚 お魚 野菜 ケーキ ご飯 朝ご飯 昼ご飯 晩ご飯 パン トースト サンドイッチ おにぎり 肉 お肉 牛肉 豚肉 鶏肉 納豆 カレー カレーライス 弁当 お弁当 和食 洋食 中華料理 日本料理".split(" ")),
  drink: new Set("水 お茶 紅茶 牛乳 ミルク ジュース コーヒー アイスコーヒー アイスティー ビール ワイン 赤ワイン 白ワイン 酒 お酒 日本酒 ウイスキー".split(" "))
};
const movementPlaces = new Set("駅 本屋 映画館 レストラン 会社 スーパー デパート 公園 空港 渋谷 家 うち 日本 学校 教室 事務所 部屋 コンビニ 喫茶店 カフェ 銀行 郵便局 病院 図書館 トイレ お手洗い ビル".split(" "));
const destinationWithoutArticle = new Set(["学校", "家", "うち", "日本", "渋谷"]);

function actionVerb(jp) {
  const form = jp.match(/^(.+?)(?:ませんでした|ません|ました|ます|ましょう)$/);
  return form && Object.hasOwn(verbGloss, form[1]) ? verbGloss[form[1]] : undefined;
}

function builderTranslate(cards){let jp=cards.map(w=>w.jp).join("");for(let l of lessons)for(let s of l.sentences)if(sentenceText(s)===jp)return {text:s.en,exact:true};let a=[...cards],question=a.at(-1)?.jp==="か";if(question)a.pop();let last=a.pop();if(!last)return null;let subject=question?"you":"I",obj="",place="",time="",topic="",focus="",adverb="",questionWord="";
let verb=actionVerb(last.jp);
let isMovement=["go","come","return"].includes(verb);
let seen=new Set();function gloss(w){let s=(w.en||"").replace(/\s*\([^)]*\)/g,"").trim().split(/\s*\/\s*|;\s*/)[0];return s.replace(/^to /,"").replace(/[.!?]$/,"")}
function phrase(w){let e=gloss(w);if(!e)return "";return e.replace(/^my /,"my ").replace(/^someone else's /,"your ")}
for(let i=0;i<a.length;i++){
  let w=a[i],n=a[i+1];
  if(w.type==="time"&&(!n||n.type!=="part")){
    if(time||questionWords.has(w.jp))return null;
    time=phrase(w);
    if(!time)return null;
    continue;
  }
  if(w.type==="adv"){
    if(adverb||!["よく","いつも","ときどき","時々"].includes(w.jp))return null;
    adverb=phrase(w);
    if(!adverb)return null;
    continue;
  }
  if(!n||n.type!=="part"||!["noun","time"].includes(w.type)||seen.has(n.jp))return null;
  seen.add(n.jp);
  let e=phrase(w).split(",")[0].trim();
  if(w.jp==="何"&&question&&n.jp==="を"&&actionObjects[verb]){
    if(questionWord)return null;
    questionWord="What";
  }else if(w.jp==="どこ"&&question&&["へ","に"].includes(n.jp)&&isMovement){
    if(questionWord||place)return null;
    questionWord="Where";
  }else{
    if(!e||questionWords.has(w.jp))return null;
    switch(n.jp){
      case "は":
      case "が":
        if(topic||focus||!["私","わたし","あなた","彼","彼女","母","父","兄","姉","弟","妹","先生","友達","友だち"].includes(w.jp))return null;
        if(n.jp==="は")topic=e;else focus=e;
        break;
      case "を":
        if(!actionObjects[verb]?.has(w.jp))return null;
        obj=["ハンバーガー","サンドイッチ","おにぎり","弁当","お弁当"].includes(w.jp)?"a "+e:e;
        break;
      case "へ":
      case "に":
        if(!isMovement||place||questionWord==="Where"||!movementPlaces.has(w.jp))return null;
        place=["家","うち"].includes(w.jp)?"home":"to "+(destinationWithoutArticle.has(w.jp)?"":"the ")+e;
        break;
      case "で":
        if(isMovement||place||!movementPlaces.has(w.jp))return null;
        place=["家","うち"].includes(w.jp)?"at home":"at the "+e;
        break;
      default:return null;
    }
  }
  i++;
}
let result="",tense="present";if(last.type==="verb"||last.type==="suruverb"){let v=verb;if(!v||!(/ます$|ました$|ません$|ませんでした$|ましょう$/.test(last.jp)))return null;if(last.jp.endsWith("ませんでした"))tense="pastneg";else if(last.jp.endsWith("ません"))tense="neg";else if(last.jp.endsWith("ました"))tense="past";else if(last.jp.endsWith("ましょう"))tense="suggest";if(topic)subject=/^I \/ me|^I$|^me$/i.test(topic)?"I":topic;else if(focus)subject=focus;const third=subject!=="I"&&!/^(you|we|they)$/i.test(subject);let pred=tense==="pastneg"?"did not "+v:tense==="neg"?(third?"does not ":"do not ")+v:tense==="past"?(pastGloss[v]||(/e$/.test(v)?v+"d":v+"ed")):third?(/[^aeiou]y$/.test(v)?v.slice(0,-1)+"ies":/(s|sh|ch|x|o)$/.test(v)?v+"es":v+"s"):v;let rest=[adverb,pred,obj,place,time].filter(Boolean).join(" ");if(tense==="suggest"&&(question||topic||focus))return null;if(tense==="suggest")result="Let's "+[v,obj,place,time].filter(Boolean).join(" ");else if(question)result=(questionWord?questionWord+" ":"")+(tense.startsWith("past")?"did":third?"does":"do")+" "+(subject==="I"?"I":subject)+" "+[tense.endsWith("neg")||tense==="neg"?"not":"",adverb,v,obj,place,time].filter(Boolean).join(" ");else result=subject+" "+rest
}else if(last.type==="end"){let e=endingMeanings[last.jp];if(!e)return null;let predCard=cards[question?cards.length-3:cards.length-2];if(!predCard||predCard.type==="part")return null; // handled below by copula-specific parser
return null
}else if(last.type==="adj"||last.type==="na"){return null}else return null;
return {text:result.charAt(0).toUpperCase()+result.slice(1)+(question?"?":"."),exact:false}}
function builderMeaning(cards){let exact=builderTranslate(cards);if(exact)return exact;let a=[...cards],q=a.at(-1)?.jp==="か";if(q)a.pop();let end=a.at(-1),pred=a.at(-2);if(!end||end.type!=="end"||!pred||!Object.hasOwn(endingMeanings,end.jp))return null;let prefix=a.slice(0,-2);let subject=q?"you":"I";if(prefix.length===2&&["は","が"].includes(prefix[1].jp))subject=prefix[0].en||"";else if(prefix.length)return null;let meaning=(pred.en||"").replace(/\s*\([^)]*\)/g,"").split(" / ")[0].trim();subject=subject.replace(/\s*\([^)]*\)/g,"").split(" / ")[0].trim();if(!subject||!meaning)return null;if(pred.jp==="好き"||pred.jp==="大好き"||pred.jp==="嫌い"){if(prefix.length!==2||prefix[1].jp!=="が"||!actionObjects.eat.has(prefix[0].jp)&&!actionObjects.drink.has(prefix[0].jp))return null;let verb=pred.jp==="嫌い"?"dislike":pred.jp==="大好き"?"really like":"like";let past=end.jp==="でした"||end.jp.endsWith("でした"),neg=end.jp.includes("ありません");let text=q?(past?"Did you ":"Do you ")+(neg?"not ":"")+verb+" "+subject: "I "+(neg?(past?"did not ":"do not "):"")+(past&&!neg?(verb==="dislike"?"disliked":verb==="really like"?"really liked":"liked"):verb)+" "+subject;return {text:text+(q?"?":"."),exact:false}}if(pred.type!=="na")return null;
if(prefix.length&& !["私","わたし","あなた","彼","彼女","母","父","兄","姉","弟","妹","先生","友達","友だち"].includes(prefix[0].jp))return null;
if(!prefix.length&&!q&&!["元気","お元気"].includes(pred.jp))subject="it";
let past=end.jp==="でした"||end.jp.endsWith("でした"),neg=end.jp.includes("ありません"),be=subject==="I"?(past?"was":"am"):/^(you|we|they)$/i.test(subject)?(past?"were":"are"):(past?"was":"is");let text=q?be+" "+subject+" "+(neg?"not ":"")+meaning:subject+" "+be+" "+(neg?"not ":"")+meaning;return {text:text.charAt(0).toUpperCase()+text.slice(1)+(q?"?":"."),exact:false}}
function builder(){header("Sentence Builder","Create your own sentences. No quiz, no score.");let select=el("select","full");select.setAttribute("aria-label","Vocabulary lessons");for(let [v,t] of [["all","All lessons"],...lessons.flatMap(l=>[["only:"+l.id,"Lesson "+titleId(l.id)+" only · "+l.title],["through:"+l.id,"Lessons 01–"+titleId(l.id)]])]){let o=el("option","",t);o.value=v;select.append(o)}select.value=builderScope;select.onchange=()=>{builderScope=select.value;save("nb.builderScope",builderScope);builderCards=[];builderType="";builderEdit=-1;builderSave();render()};main.append(select);
let line=el("div","cardline builder-line");builderCards.forEach((w,i)=>{let b=btn("",()=>{builderType=w.type;builderEdit=i;render()},"builder-card");b.append(studyToken(w.jp,w.type,w.ro));line.append(b)});let board=card(el("h3","","Your sentence"),builderCards.length?line:para("Tap a colored shape below to add your first word.","muted"));if(builderCards.length){board.append(actions(btn("Undo",()=>{builderCards.pop();builderSave();builderType="";render()}),btn("Clear",()=>{builderCards=[];builderSave();builderType="";render()})),actions(btn("▶ Listen",()=>audio(builderCards.map(w=>w.jp).join(""))),btn("Show English",()=>{let result=builderMeaning(builderCards);builderResult=result?result.text+(result.exact?"":"\n(Approximate translation · beginner grammar)"):"This combination is not supported by the offline translator yet. Try a simpler sentence pattern.";render()},"primary")));if(builderResult)board.append(para(builderResult,"builder-result"))}main.append(board,el("h2","","Add a shape"));
let shapes=el("div","builder-shapes");for(let t of ["noun","verb","time","adj","na","suru","suruverb","adv","part","end","phrase"]){let b=btn("",()=>{builderType=t;builderEdit=-1;render()},"builder-shape "+(builderType===t?"selected":""));b.append(token(t==="part"?"Connector":labels[t],t));shapes.append(b)}main.append(shapes);
if(builderType){let pool=builderPool().filter(w=>w.type===builderType);let panel=card(row(el("h3","",labels[builderType]+" · "+pool.length),btn("Close",()=>{builderType="";builderEdit=-1;render()})));let input=el("input","full");input.type="search";input.placeholder="Search romaji, Japanese, English";let items=el("div","builder-bank");const draw=()=>{items.replaceChildren();let q=normalize(input.value);for(let w of pool.filter(w=>normalize(w.ro+" "+w.jp+" "+w.en).includes(q))){let b=btn("",()=>{if(builderEdit>=0)builderCards[builderEdit]=w;else builderCards.push(w);builderEdit=-1;builderType="";builderSave();render()},"builder-option");b.append(studyToken(w.jp,w.type,w.ro),el("small","",w.en||"Lesson "+titleId(w.lesson)));items.append(b)}if(!items.children.length)items.append(para("No words of this type in the selected lessons.","muted"))};input.oninput=draw;panel.append(input,items);if(builderEdit>=0)panel.append(btn("Remove this card",()=>{builderCards.splice(builderEdit,1);builderEdit=-1;builderType="";builderSave();render()},"full"));main.append(panel);draw()}main.append(para("Only words and connectors found in your selected lessons are offered. The offline English translator supports basic patterns; it does not validate every possible sentence.","muted"))}


let templateFilter="statement",activeTemplate=null,templateValues=[],templateSlot=-1,templateSearch="",templateTranslation=false;
const questionWords=new Set(["何","何人","何曜日","何時","何歳","おいくつ","何月","何日","どこ","どちら","いつ","誰","いくら","どう"]);
function templateRole(t){return t[1]==="part"?"connector":t[1]==="end"?"ending":questionWords.has(t[0])?"question":t[1]}
function templateList(){let result=[];for(const l of builderLessons()){let seen=new Set();for(const s of l.sentences){if(!s.tokens.every(t=>t[2])||s.tokens.length<2)continue;let isQ=s.tokens.at(-1)[0]==="か";if(s.tokens.slice(0,-1).some(t=>t[0]==="か"))continue;let key=s.tokens.map(t=>["verb","suruverb"].includes(t[1])&&actionVerb(t[0])?t[1]+":"+actionVerb(t[0]):["connector","ending","question"].includes(templateRole(t))?templateRole(t)+":"+t[0]:t[1]).join("|");if(seen.has(key))continue;seen.add(key);result.push({lesson:l.id,s,isQ,key})}}return result}
function templateLabel(t){return templateRole(t)==="question"?"Question word":t[1]==="part"?t[2]:t[1]==="end"?"Ending":labels[t[1]]||t[1]}
function templateShape(t){let n=token(t[0],t[1]);n.replaceChildren(document.createTextNode(templateLabel(t)));n.classList.add("template-placeholder");return n}
function chooseTemplate(t){activeTemplate=t;templateValues=t.s.tokens.map(()=>null);templateSlot=-1;templateSearch="";templateTranslation=false;render()}
function templateOptions(t){let pool=builderPool().filter(w=>w.type===t[1]);let role=templateRole(t);if(role==="question")pool=pool.filter(w=>w.jp===t[0]);else if(role==="connector"){pool=pool.filter(w=>w.jp===t[0])}else if(role==="ending"){pool=pool.filter(w=>Object.hasOwn(endingMeanings,w.jp))}else{pool=pool.filter(w=>!questionWords.has(w.jp));if(t[1]==="adj"){let pred=/です$|ありませんでした$|ありません$/.test(t[0]);pool=pool.filter(w=>/です$|ありませんでした$|ありません$/.test(w.jp)===pred)}}const tokens=activeTemplate.s.tokens;
const index=tokens.indexOf(t);
const particle=tokens[index+1]?.[0];
const predicate=tokens.findLast(token=>token[1]==="verb"||token[1]==="suruverb");
const expectedVerb=actionVerb(predicate?.[0]||"");
if(role==="noun"&&particle==="を"&&actionObjects[expectedVerb]){
  pool=pool.filter(w=>actionObjects[expectedVerb].has(w.jp));
}
if(role==="noun"&&["へ","に"].includes(particle)&&["go","come","return"].includes(expectedVerb)){
  pool=pool.filter(w=>movementPlaces.has(w.jp));
}
if((role==="verb"||role==="suruverb")&&expectedVerb){
  pool=pool.filter(w=>actionVerb(w.jp)===expectedVerb);
}
let original={jp:t[0],ro:t[2],type:t[1],en:"",lesson:activeTemplate.lesson};if(!pool.some(w=>w.jp===original.jp&&w.ro===original.ro))pool.unshift(original);return pool}
function templateBuilder(){header("Sentence Builder","Choose a pattern and fill its colored shapes.");let select=el("select","full");select.setAttribute("aria-label","Vocabulary lessons");for(let [v,t] of [["all","All lessons"],...lessons.flatMap(l=>[["only:"+l.id,"Lesson "+titleId(l.id)+" only · "+l.title],["through:"+l.id,"Lessons 01–"+titleId(l.id)]])]){let o=el("option","",t);o.value=v;select.append(o)}select.value=builderScope;select.onchange=()=>{builderScope=select.value;save("nb.builderScope",builderScope);activeTemplate=null;templateSlot=-1;render()};main.append(select,actions(...[["statement","Statements"],["question","Questions"],["free","Free build"]].map(([v,t])=>btn(t,()=>{templateFilter=v;activeTemplate=null;templateSlot=-1;render()},templateFilter===v?"selected":""))));if(templateFilter==="free"){builder();return}
if(!activeTemplate){let list=templateList().filter(t=>t.isQ===(templateFilter==="question"));let topics=[...new Set(list.map(topicOf))];let topicSel=el("select","full");for(let t of ["all",...topics]){let o=el("option","",t==="all"?"All topics":t);o.value=t;topicSel.append(o)}if(!topics.includes(builderTopic))builderTopic="all";topicSel.value=builderTopic;topicSel.onchange=()=>{builderTopic=topicSel.value;render()};main.append(topicSel);if(builderTopic!=="all")list=list.filter(t=>topicOf(t)===builderTopic);if(!list.length){main.append(card(para("No matching patterns in the selected lessons.")));return}let last=-1;for(let t of list){if(last!==t.lesson){main.append(el("h2","","Lesson "+titleId(t.lesson)+" · "+(findLesson(t.lesson)?.title||"")));last=t.lesson}let b=btn("",()=>chooseTemplate(t),"template-select");let line=el("div","cardline");t.s.tokens.forEach(x=>line.append(templateShape(x)));b.append(line,el("small","","Example meaning: "+t.s.en));main.append(b)}return}
let t=activeTemplate;main.append(row(btn("‹ Patterns",()=>{activeTemplate=null;templateSlot=-1;render()}),el("small","","Lesson "+titleId(t.lesson))));let line=el("div","cardline");t.s.tokens.forEach((x,i)=>{let b=btn("",()=>{templateSlot=i;templateSearch="";render()},"builder-card"+(templateSlot===i?" selected":""));b.append(templateValues[i]?studyToken(templateValues[i].jp,templateValues[i].type,templateValues[i].ro):templateShape(x));line.append(b)});let complete=templateValues.every(Boolean);let board=card(el("h3","","Your sentence"),line,para(templateValues.filter(Boolean).length+" / "+templateValues.length+" shapes filled","muted"));if(complete){let r=builderMeaning(templateValues);board.append(el("small","","English meaning"),para(r?r.text+(r.exact?"":" (Approximate)"):"Check the words and particles, or try a simpler pattern. The app could not verify this combination.","builder-result"),btn("▶ Listen",()=>audio(templateValues.map(w=>w.jp).join(""))))}board.append(btn("Clear pattern",()=>{templateValues=t.s.tokens.map(()=>null);templateSlot=-1;render()},"full"));main.append(board);
if(templateSlot>=0){let slot=templateSlot,x=t.s.tokens[slot],pool=templateOptions(x);let panel=card(row(el("h3","","Choose "+templateLabel(x)),btn("Close",()=>{templateSlot=-1;render()})));let input=el("input","full");input.type="search";input.placeholder="Search romaji or English";let items=el("div","template-bank");let draw=()=>{items.replaceChildren();let q=normalize(input.value);for(let w of pool.filter(w=>normalize(w.ro+" "+w.jp+" "+w.en).includes(q))){let b=btn("",()=>{templateValues[slot]=w;templateSlot=-1;render()},"builder-option");b.append(studyToken(w.jp,w.type,w.ro),el("small","",w.en||"Lesson "+titleId(w.lesson)));items.append(b)}};input.oninput=draw;panel.append(input,items);main.append(panel);draw()}else if(!complete)main.append(para("Tap any empty shape to choose a word or connector.","muted"))}


let currentLesson=load("nb.currentLesson",1),reviewRecords=load("nb.reviewRecords",{}),reviewSession=[],reviewIndex=0,reviewReveal=false,reviewStarted=false,grammarTab="lesson",trainerVerb="",builderTopic="all";
function menuItem(title,desc,fn){let b=btn("",fn,"menu-item");b.append(add(el("span","grow"),el("strong","",title),el("small","",desc)),el("span","menu-chevron","›"));return b}
function launchLesson(id,to){currentLesson=Number(id);save("nb.currentLesson",currentLesson);chooseScope(id);builderScope="only:"+id;blankScope=builderScope;activeTemplate=null;templateSlot=-1;save("nb.builderScope",builderScope);save("nb.blankScope",blankScope);nav(to)}
function progressPage(){
  const total=progress(lessons);
  header("Progress","Your study progress across all lessons.");
  main.append(card(
    el("h3","","Vocabulary"),bar(total.learned,total.words),
    para(total.learned+" / "+total.words+" words learned","muted"),
    el("h3","","Sentences"),bar(total.slearned,total.sentences),
    para(total.slearned+" / "+total.sentences+" sentences learned","muted")
  ));
  const lesson=findLesson(currentLesson)||lessons[0];
  if(lesson)main.append(menuItem("Continue lesson","Lesson "+titleId(lesson.id)+" · "+lesson.title,()=>launchLesson(lesson.id,"lesson")));
  main.append(menuItem("Daily review","Practice difficult words",()=>nav("review")));
}
function lessonLibrary(){header("Lessons","Choose a lesson to study.");if(lessons.length){
    const openVocabulary=btn("",()=>{chooseScope("all");nav("words")},"primary full vocabulary-library-button");
    const chevron=el("span","vocabulary-library-chevron","›");
    chevron.setAttribute("aria-hidden","true");
    openVocabulary.append(add(el("span"),el("strong","","Browse vocabulary"),el("small","","All lessons")),chevron);
    main.append(openVocabulary);
  }for(let l of lessons){let p=progress([l]),b=btn("",()=>launchLesson(l.id,"lesson"),"menu-item");b.append(el("span","num",titleId(l.id)),add(el("span","grow"),el("strong","",l.title),el("small","",p.learned+"/"+p.words+" words · "+p.sentences+" sentences")),el("span","menu-chevron","›"));main.append(b)}}
function lessonPage(){let l=findLesson(currentLesson);if(!l){lessonLibrary();return}main.append(btn("‹ All lessons",()=>nav("lessons")));header("Lesson "+titleId(l.id),l.title);let p=progress([l]);main.append(card(bar(p.learned,p.words),para(p.learned+" / "+p.words+" words learned","muted")));for(let [t,d,v] of [["Study material",(l.pdf||l.pdfPath)?"Original PDF":"Interactive lesson notes · original PDF not attached","notes"],["Vocabulary","Related words, pronunciation","words"],["Grammar","Particles and conjugation","grammar"],["Example sentences","Read and listen","sentences"],["Sentence Builder","Create your own sentences","builder"],["Practice","Flashcards and quizzes","practice"]])main.append(menuItem(t,d,()=>launchLesson(l.id,v)))}
function notesPage(){let l=findLesson(currentLesson);if(!l){lessonLibrary();return}header("Lesson "+titleId(l.id)+" · Study material",l.title);main.append(btn("‹ Lesson",()=>nav("lesson")));if(l.pdf||l.pdfPath)main.append(btn("Open original PDF",()=>openReader(l.id),"primary full"));else main.append(card(para("Original PDF not attached. Read the interactive lesson notes below.","muted"),btn("Attach original PDF",()=>{pdfTarget=l.id;pdfInput.click()},"full")));main.append(el("h2","","Vocabulary"));const words=entries("words",[l]);
vocabularyGroups(main,words,false,Boolean(lessonVocabularyTopics[l.id]),l.id);main.append(el("h2","","Example sentences"));for(let s of l.sentences)main.append(card(sentenceLine(s),para(s.en),btn("▶ Listen",()=>audio(sentenceText(s)))));}
const lessonGrammar={
  1:[
    ["Introducing yourself","Use your name followed by desu. Use hajimemashite when meeting someone for the first time.","Hajimemashite.","Yaruda desu."],
    ["Asking someone’s name","Wa introduces the topic. Nan means “what”, and ka marks the polite question.","Onamae wa nan desu ka?"],
    ["Yes and no answers","Start with hai for yes or iie for no. After iie, you can give the correct information.","Gakusei desu ka?","Iie, kaishain desu."]
  ],
  2:[
    ["Country, nationality and language","Use the country name on its own for the place. Add -jin for nationality or -go for a language.","Okuni wa dochira desu ka?","Cheko desu.","Watashi wa Cheko-jin desu."],
    ["Talking about languages","Use language + o + hanashimasu to say what language you speak.","Chekogo o hanashimasu.","Nihongo o hanashimasu."],
    ["Making a polite request","Use the te-form + kudasai to ask someone to do something.","Yaruda to yonde kudasai.","Namae o kaite kudasai."]
  ],
  3:[
    ["Asking how someone is","Ogenki desu ka? is a polite way to ask how someone is. In your reply, use genki desu.","Ogenki desu ka?","Hai, genki desu."],
    ["Weekdays in the present and past","Use nan-yōbi for “what day of the week”. Use desu for today or tomorrow and deshita for yesterday.","Kyō wa nan-yōbi desu ka?","Kinō wa nan-yōbi deshita ka?"],
    ["Time expressions","Use ni after a specific weekday in this pattern. Relative time words such as ashita can stand on their own.","Nichiyōbi ni Nihongo o benkyō shimasu.","Ashita gakkō e ikimasu."]
  ],
  4:[
    ["Asking what year it is","Use nan-nen to ask the year. In the answer, put -nen after the year number.","Kotoshi wa nan-nen desu ka?","Rainen wa nisen nijūnana-nen desu."],
    ["Asking where someone is going","Doko means “where”. Use e after the destination, followed by ikimasu.","Doko e ikimasu ka?","Hon’ya e ikimasu."],
    ["Connecting nouns with no","No connects the place or group to the noun that follows. Igirisu no gakkō means “a school in the UK” in this example.","Igirisu no gakkō e ikimashita."]
  ],
  5:[
    ["Going and coming","Use ikimasu for going and kimasu for coming. Put e after the destination.","Nihon e ikimasu.","Ashita koko e kimasu ka?"],
    ["Past and non-past","Use -mashita for completed past actions. With ashita, the -masu form refers to tomorrow.","Kinō kōen e ikimashita.","Ashita sūpā e ikimasu."],
    ["Making a suggestion","Use -mashō to suggest doing something together.","Eigakan e ikimashō."]
  ],
  6:[
    ["Negative and past negative","Use -masen for a negative non-past action and -masen deshita for a negative past action.","Iie, ikimasen.","Iie, ikimasen deshita."],
    ["Saying “nowhere”","Use doko e mo with a negative movement verb to say you did not go anywhere or will not go anywhere.","Doko e mo ikimasen deshita.","Ashita doko e mo ikimasen."],
    ["Humble and respectful movement verbs","Mairimasu is a humble way to talk about your own movement. Irasshaimasu is respectful when speaking about another person.","Ashita kaisha e mairimasu.","Tanaka-san wa nanji ni irasshaimasu ka?"]
  ],
  7:[
    ["Food and drink as objects","Put o after the food or drink. Use tabemasu for eating and nomimasu for drinking.","Sushi o tabemasu.","Ocha o nomimasu."],
    ["Asking what someone had","Use nani o for “what” as the object. Use -mashita when asking about a completed action.","Kinō nani o tabemashita ka?","Kinō rāmen o tabemashita."],
    ["Negative past of an action","Use -masen deshita to say you did not do something.","Kēki o tabemasen deshita."]
  ],
  8:[
    ["Choosing a verb for clothes","Use kimasu for upper-body clothes and hakimasu for footwear and items such as trousers.","Tī shatsu o kimasu.","Kutsu o hakimasu.","Zubon o hakimasu."],
    ["Destination and place of action","Use e for where you go and de for where an action takes place.","Resutoran e ikimasu.","Resutoran de tabemasu."],
    ["Answering a past yes/no question","You can answer with hai + the past verb or iie + the negative past verb. You can leave out the object when it is understood.","Kinō nattō o tabemashita ka?","Iie, tabemasen deshita."]
  ],
  9:[
    ["Making verbs with suru","Combine an activity noun with suru. In polite speech, suru becomes shimasu, or shimashita in the past.","Ie de benkyō shimasu.","Resutoran de shokuji shimashita."],
    ["Asking where an action happens","Use doko de to ask where. Replace doko with the place in your answer.","Doko de benkyō shimasu ka?","Ie de benkyō shimasu."],
    ["Talking about plans","Konban sets the time. Nani o shimasu ka? asks what someone is going to do.","Konban nani o shimasu ka?","Konban ie de ryōri shimasu."]
  ],
  10:[
    ["Talking about shopping","Use o for the item and de for the place where you buy it. Kaimashita is the polite past of kau.","Nani o kaimashita ka?","Kinō depāto de kutsu o kaimashita."],
    ["Past descriptions","For regular i-adjectives, replace the final -i with -katta for the past, then add desu for polite speech.","Oishikatta desu ka?","Kutsu wa takakatta desu."],
    ["Stating the price","Use the item + wa + amount in yen + desu.","Kēki wa roppyaku-en desu."]
  ],
  11:[
    ["Present and past i-adjectives","Yasui is the non-past form. Replace the final -i with -katta to get yasukatta.","Yasui desu.","Yasukatta desu."],
    ["Negative i-adjectives","Replace the final -i with -ku and add nai for the plain non-past negative. Nakatta is past negative. Arimasen deshita is another polite past-negative ending.","Yasuku nai.","Iie, takaku nakatta desu.","Yasuku arimasen deshita."],
    ["The irregular adjective ii","Ii means “good”. Its past form is yokatta, based on yoi.","Ii shatsu desu ne.","Hai, yokatta desu."]
  ],
  12:[
    ["Putting an adjective before a noun","Use an i-adjective directly before the noun. Use na between a na-adjective and a noun, as in suki na tabemono.","Oishii pan o tabemasu.","Suki na tabemono wa nan desu ka?"],
    ["Describing something with a na-adjective","Use the adjective without na before desu or deshita.","Toshokan wa shizuka desu.","Machi wa nigiyaka deshita."],
    ["Saying what you like","Use the thing you like + ga + suki desu. Daisuki makes the preference stronger.","Sushi ga suki desu.","Sakkā ga daisuki desu."]
  ],
  13:[
    ["Asking about favorites","Use suki na + category + wa nan desu ka? to ask for a favorite food, drink or sport.","Suki na supōtsu wa nan desu ka?","Ocha ga suki desu."],
    ["Joining adjectives","Use de after a na-adjective. For a regular i-adjective, replace the final -i with -kute.","Shizuka de kirei desu.","Yasukute oishii desu."],
    ["Joining nouns with to","Use to between the two things you are listing before ga suki desu.","Sushi to rāmen ga suki desu."]
  ],
  14:[
    ["Asking about the weather","Use dō desu ka? to ask what the weather is like. For the past, use dō deshita ka?","Kyō no tenki wa dō desu ka?","Kinō no tenki wa dō deshita ka?","Kinō wa ame deshita."],
    ["Saying what you understand","Use ga with wakarimasu to mark what you understand. Sukoshi means “a little”.","Nihongo ga wakarimasu ka?","Sukoshi wakarimasu."],
    ["Counting people","Use nan-nin to ask how many people. San-nin is three and yo-nin is four.","Nan-nin desu ka?","San-nin desu.","Yo-nin desu."]
  ],
  15:[
    ["Your family and someone else’s","Use terms such as haha and chichi when talking about your own parents to someone outside your family. Use okāsan and otōsan when asking about their parents.","Okāsan wa ogenki desu ka?","Hai, haha wa genki desu.","Hai, chichi wa genki desu."],
    ["Counting and listing family","Use nan-nin to ask how many people are in the family. Join family members with to.","Gokazoku wa nan-nin desu ka?","Tsuma to musuko to musume to watashi desu."],
    ["Saying who you have in your family","Use a person + ga imasu to say you have that family member. Irasshaimasu is the respectful form used in the question.","Gokyōdai wa irasshaimasu ka?","Hai, ane ga imasu."]
  ],
  16:[
    ["Asking and saying someone’s age","Use nan-sai for “how old”. Oikutsu is a more polite option. Use the age followed by desu in your answer.","Nan-sai desu ka?","Oikutsu desu ka?","Yonjū-ni-sai desu."],
    ["Asking the day of the week","Use nan-yōbi. Kyō means today and ashita means tomorrow. Wa marks the time you are asking about.","Kyō wa nan-yōbi desu ka?","Ashita wa mokuyōbi desu."],
    ["Asking the full date","Ask nan-gatsu nan-nichi for the month and day. Say the month before the day. Kokonoka is the ninth day of the month.","Kyō wa nan-gatsu nan-nichi desu ka?","Kyō wa jūni-gatsu kokonoka desu."]
  ],
  17:[
    ["Asking when a birthday is","Use otanjōbi wa itsu desu ka? to ask when someone’s birthday is. Answer with the month followed by the day and desu. Tsuitachi is the first day of the month.","Otanjōbi wa itsu desu ka?","Shi-gatsu tsuitachi desu."],
    ["Saying where you are from and where you live","Use place + shusshin desu for where you are from and place + ni sunde imasu for where you live now.","Goshusshin wa dochira desu ka?","Cheko shusshin desu.","Moriya ni sunde imasu."],
    ["Talking about how long you’ve studied","Put the duration before the activity. Use the te-form + imasu for an activity that is ongoing. Rok-kagetsu means six months.","Rok-kagetsu Nihongo o benkyō shite imasu."]
  ]
};

const particleGuide=[
  ["へ","e","Direction","Use after a destination with a movement verb."],
  ["を","o","Object","Marks the object of an action."],
  ["で","de","De in context","De can mark the place of an action. Between adjectives, it can link descriptions."],
  ["が","ga","Ga in context","Ga can mark the subject. It also marks what you like or understand in patterns with suki or wakarimasu."],
  ["は","wa","Topic","Introduces what you are talking about."],
  ["の","no","Relationship","Connects nouns, including possession."],
  ["か","ka","Question","Add at the end of a polite question."],
  ["に","ni","Ni in context","Ni can mark a specific time, a destination or a place of residence."],
  ["と","to","To in context","To can join nouns or mark a quoted name or expression."],
  ["も","mo","Mo in context","Mo often means “also”. After doko e with a negative verb, it gives the meaning “nowhere”."]
];
function particleExample(tokens){
  const example=el("div","cardline particle-example");
  for(const [jp,type,ro,role=labels[type]] of tokens){
    const item=el("span","particle-example-word");
    item.append(studyToken(jp,type,ro),el("small","muted",role));
    example.append(item);
  }
  return example;
}
function grammarExample(example){
  return example.tokens.every(token=>token[2])?particleExample(example.tokens):sentenceLine(example);
}
function grammarPage(){
  const lesson=findLesson(currentLesson)||lessons[0];
  if(!lesson){header("Grammar","Open a lesson first.");return}
  main.append(btn("‹ Lesson "+titleId(lesson.id),()=>launchLesson(lesson.id,"lesson")));
  header("Grammar · Lesson "+titleId(lesson.id),lesson.title);
  main.append(actions(...[["lesson","Lesson grammar"],["particles","Particles"],["verbs","Verb trainer"]]
    .map(([tab,title])=>btn(title,()=>{grammarTab=tab;render()},grammarTab===tab?"selected":""))));

  const byRomaji=new Map(lesson.sentences.map(example=>[normalize(example.romaji),example]));
  const topics=(lessonGrammar[lesson.id]||[]).map(([title,rule,...readings])=>({
    title,rule,examples:readings.map(reading=>byRomaji.get(normalize(reading))).filter(Boolean)
  })).filter(topic=>topic.examples.length);

  if(grammarTab==="lesson"){
    for(const {title,rule,examples} of topics){
      const panel=card(el("h3","",title),para(rule,"muted"));
      for(const example of examples)panel.append(grammarExample(example),para(example.en));
      main.append(panel);
    }
    if(!topics.length){
      const examples=lesson.sentences.slice(0,4);
      for(const example of examples)main.append(card(sentenceLine(example),para(example.en)));
      if(!examples.length)main.append(para("No grammar examples are available for this lesson."));
    }
    main.append(menuItem("Practice these sentence patterns","Open Sentence Builder for this lesson",()=>launchLesson(lesson.id,"builder")));
    return;
  }
  if(grammarTab==="particles"){
    const examples=[...topics.flatMap(topic=>topic.examples),...lesson.sentences];
    let shown=0;
    for(const [jp,ro,title,rule] of particleGuide){
      const example=examples.find(sentence=>sentence.tokens.some(t=>t[0]===jp&&t[1]==="part"));
      if(!example)continue;
      main.append(card(row(studyToken(jp,"part",ro),el("strong","",title)),para(rule,"muted"),grammarExample(example),para(example.en)));
      shown++;
    }
    if(!shown)main.append(para("No particle examples are available for this lesson."));
    return;
  }
  grammarVerbTrainer(lesson);
}
function grammarVerbTrainer(lesson){
  const verbs=new Map();
  function addVerb(jp,ro,type){
    if(["verb","suruverb"].includes(type)&&jp.endsWith("ます")&&ro?.endsWith("masu")){
      verbs.set(jp,{jp,ro,type});
    }
  }
  for(const sentence of lesson.sentences)for(const [jp,type,ro] of sentence.tokens)addVerb(jp,ro,type);
  for(const word of lesson.words)addVerb(word.polite||word.jp,word.romaji,word.type);
  if(!verbs.size){main.append(para("No polite verbs found in this lesson."));return}
  const verb=verbs.get(trainerVerb)||verbs.values().next().value;
  const select=el("select","full");
  select.setAttribute("aria-label","Verb from this lesson");
  for(const {jp,ro} of verbs.values()){
    const option=el("option","",ro);
    option.value=jp;
    select.append(option);
  }
  select.value=verb.jp;
  select.onchange=()=>{trainerVerb=select.value;render()};
  main.append(select);
  for(const {label,jp,ro} of politeVerbForms(verb.jp,verb.ro)){
    main.append(card(el("small","",label),row(studyToken(jp,verb.type,ro),audioBtn(jp))));
  }
}
function dueWords(){let now=Date.now();return entries("words",lessons).filter(w=>!reviewRecords[key(w)]||reviewRecords[key(w)].due<=now).sort((a,b)=>(reviewRecords[key(a)]?.due||0)-(reviewRecords[key(b)]?.due||0))}
function reviewPage(){header("Daily review","Review a small batch of words.");if(!reviewStarted){let due=dueWords();main.append(card(el("h2","",due.length+" words ready"),para("Practice up to 15 words per session. Difficult words return sooner.","muted"),btn("Start review",()=>{reviewSession=due.slice(0,15);reviewIndex=0;reviewReveal=false;reviewStarted=true;render()},"primary full")),menuItem("Flashcards & quiz","Choose lesson, direction and mode",()=>nav("practice")),menuItem("Listening","Reveal the Japanese after listening",()=>nav("listen")),menuItem("Fill in the blanks","Complete sentence cards",()=>nav("blanks")));return}let w=reviewSession[reviewIndex];if(!w){main.append(card(el("h2","","Review complete"),para(reviewIndex+" words reviewed"),btn("Back to review",()=>{reviewStarted=false;render()},"primary full")));return}main.append(para((reviewIndex+1)+" / "+reviewSession.length,"muted"),bar(reviewIndex,reviewSession.length));let box=card(wordCard(w),audioBtn(w.polite||w.jp));if(!reviewReveal)box.append(btn("Reveal meaning",()=>{reviewReveal=true;render()},"primary full"));else{box.append(el("h2","",w.en));let g=el("div","grid");for(let [name,days] of [["Again",0.007],["Hard",1],["Good",3],["Easy",7]])g.append(btn(name,()=>{let prev=reviewRecords[key(w)]?.interval||0;let interval=name==="Again"?days:Math.max(days,prev*(name==="Easy"?2.5:name==="Good"?1.8:1.2));reviewRecords[key(w)]={due:Date.now()+interval*86400000,interval};save("nb.reviewRecords",reviewRecords);reviewIndex++;reviewReveal=false;render()}));box.append(g)}main.append(box,btn("End session",()=>{reviewStarted=false;render()}))}
let listenIndex=0,listenReveal=false;
function listeningPage(){header("Listening","Listen first, then reveal the sentence.");let a=entries("sentences");main.append(scopeControl());let x=a[listenIndex%Math.max(1,a.length)];if(!x){main.append(para("No sentences."));return}main.append(card(btn("▶ Listen",()=>audio(sentenceText(x)),"primary full"),listenReveal?sentenceLine(x):btn("Reveal",()=>{listenReveal=true;render()},"full"),listenReveal?para(x.en):null,btn("Next sentence",()=>{listenIndex++;listenReveal=false;render()},"full")))}
function topicOf(t){let a=t.s.tokens.map(x=>x[0]);if(a.some(x=>/行き|来ます|来ました|来ません/.test(x)))return "Going somewhere";if(a.some(x=>/食べ|飲み/.test(x)))return "Eating & drinking";if(a.some(x=>/好き|嫌い/.test(x)))return "Likes & dislikes";if(a.some(x=>/家族|兄弟|何人/.test(x)))return "Family";if(a.some(x=>/天気|晴れ|雨|雪/.test(x)))return "Weather";if(a.some(x=>/曜日|何歳|誕生日|何月|何日/.test(x)))return "Time & dates";if(t.s.tokens.some(x=>x[1]==="adj"||x[1]==="na"))return "Descriptions";return "Other patterns"}

function settings(){header("Settings","Your device, your study data.");main.append(japaneseAudioSettings());refreshJapaneseVoiceOptions();let p=progress(lessons);main.append(card(el("h3","","Study progress"),para(p.learned+" / "+p.words+" words · "+p.slearned+" / "+p.sentences+" sentences"),bar(p.learned,p.words),btn("Export progress",()=>{let blob=new Blob([JSON.stringify({format:"nihongo-progress-v1",known},null,2)],{type:"application/json"});let a=document.createElement("a"),u=URL.createObjectURL(blob);a.href=u;a.download="Nihongo_Progress.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)},"full")));let box=card(el("h3","","Lessons"),para("Import additional packs to add new lessons or replace existing lesson IDs. Your learned words and sentences stay marked.","muted"),btn("Import lesson pack",()=>fileInput.click(),"primary full"));main.append(box,card(el("h3","","Display"),btn(prefs.romaji?"Hide rōmaji":"Show rōmaji",()=>{prefs.romaji=!prefs.romaji;storePrefs();render()},"full"),btn(prefs.english?"Hide English in sentence list":"Show English in sentence list",()=>{prefs.english=!prefs.english;storePrefs();render()},"full")),card(el("h3","","Install on your phone"),para("iPhone: open in Safari, tap Share, then Add to Home Screen. Android: open in Chrome, tap the menu, then Install app or Add to Home screen."),para("Study packs and progress are stored locally in this browser or installed app. Import after installation if the browser and installed app use separate storage. Keep your downloaded pack as a backup. Audio depends on device speech support. The app can work offline after its files have been cached successfully.","notice")),card(el("h3","","App updates"),para("Updates are checked automatically when you open or return to the app. Your study progress stays on this device.","muted"),btn("Check for updates",async()=>{await checkAppUpdate();if(!reloadPending){notice="Update check requested. New versions install automatically when available.";render()}},"full")),para("Nihongo Benkyo · v3.3.32","muted"))}
function render(){main.replaceChildren();for(const b of document.querySelectorAll("nav button")){if(b.dataset.view===(["reader","lesson","notes","words","sentences","grammar"].includes(view)?"lessons":["practice","blanks","listen"].includes(view)?"review":view))b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")}if(notice){let c=card(para(notice));if(!busy)c.append(btn("Dismiss",()=>{notice="";render()}));main.append(c)}if(view==="progress"||view==="home")progressPage();else if(view==="lessons")lessonLibrary();else if(view==="lesson")lessonPage();else if(view==="notes")notesPage();else if(view==="grammar")grammarPage();else if(view==="review")reviewPage();else if(view==="listen")listeningPage();else if(view==="reader")reader();else if(view==="words"||view==="sentences")study(view);else if(view==="practice")practice();else if(view==="blanks")fillBlanks();else if(view==="builder")templateBuilder();else settings()}
for(const b of document.querySelectorAll("nav button"))b.onclick=()=>nav(b.dataset.view);$("#settings-top")?.addEventListener("click",()=>nav("settings"));
$("#settings-top")?.before(exampleModeControl());
window.speechSynthesis?.addEventListener("voiceschanged",refreshJapaneseVoiceOptions);
// Honor the theme chosen for the original layout before layouts were merged.
const originalTheme=load("nb.layoutThemes",null)?.[1];
if(originalTheme==="light"||originalTheme==="dark"){
  prefs.theme=originalTheme;
  if(save("nb.prefs",prefs))save("nb.layoutThemes",null);
}
$("#layout-switch")?.remove();
$("#theme").onclick=()=>{
  prefs.theme=prefs.theme==="dark"?"light":"dark";
  document.documentElement.dataset.theme=prefs.theme;
  storePrefs();
};
document.documentElement.dataset.theme=prefs.theme;

// Check installed PWA updates on launch, resume, reconnect and periodically.
let updateRegistration=null, updateBusy=false, reloadPending=false, hadController=!!navigator.serviceWorker?.controller, updateTimer=null;
function applyPendingUpdate(){if(!reloadPending||document.visibilityState==="hidden"||busy||view==="practice"||view==="reader"||view==="blanks"||view==="builder"||view==="review"||view==="listen")return;reloadPending=false;location.reload()}
function offerUpdate(){reloadPending=true;if(document.visibilityState==="hidden")return;if(busy||view==="practice"||view==="reader"||view==="blanks"||view==="builder"||view==="review"||view==="listen"){let n=document.getElementById("update-notice");if(!n){n=el("div","update-notice");n.id="update-notice";n.setAttribute("role","status");n.append(el("span","","New version ready"),btn("Update now",()=>location.reload(),"primary"));document.body.append(n)}}else applyPendingUpdate()}
async function checkAppUpdate(){if(updateBusy||!updateRegistration||!navigator.onLine)return;updateBusy=true;try{await updateRegistration.update();if(updateRegistration.waiting)updateRegistration.waiting.postMessage({type:"SKIP_WAITING"})}catch(e){}finally{updateBusy=false}}
async function initUpdates(){if(!("serviceWorker" in navigator))return;navigator.serviceWorker.addEventListener("controllerchange",()=>{if(hadController)offerUpdate();hadController=true});try{updateRegistration=await navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"});await checkAppUpdate();document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){applyPendingUpdate();checkAppUpdate()}});window.addEventListener("pageshow",checkAppUpdate);window.addEventListener("focus",checkAppUpdate);window.addEventListener("online",checkAppUpdate);updateTimer=setInterval(()=>{if(document.visibilityState==="visible")checkAppUpdate()},60000)}catch(e){}}

(async()=>{try{db=await openDB();lessons=await readDB();try{const response=await fetch("./lessons.json",{cache:"no-cache"});if(!response.ok)throw Error("Lesson download failed");const pack=await response.json();if(pack.format!=="nihongo-benkyo-pack-v1"||!pack.lessons.every(validLesson))throw Error("Invalid lesson data");const merged=pack.lessons.map(l=>{const existing=findLesson(l.id);return (l.pdf||l.pdfPath)?{...l,pages:l.pages||[]}:existing&&existing.pdf?{...l,pdf:existing.pdf,pages:existing.pages}:l});await writeDB(merged);lessons=await readDB()}catch(e){if(!lessons.length)notice="Lesson download unavailable. Reopen when connected to the internet."}if(prefs.scope!=="all"&&!findLesson(prefs.scope))prefs.scope="all"}catch(e){notice="Local storage is not available. Try Safari or Chrome outside private browsing."}resetDeck();render();initUpdates()})();
})();
