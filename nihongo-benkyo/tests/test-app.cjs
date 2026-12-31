const fs=require('fs'),vm=require('vm'),assert=require('assert');
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.dataset={};this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v,removeProperty:k=>delete this.styles[k]};this.className='';this.attributes={};this.textContent='';this.height=0;this.events={};this._open=false;this.hidden=false;this.classList={add:(...vs)=>{this.className=[...new Set([...this.className.split(' ').filter(Boolean),...vs])].join(' ')},remove:(...vs)=>{this.className=this.className.split(' ').filter(v=>!vs.includes(v)).join(' ')},toggle:(v,b)=>{const active=b??!this.classList.contains(v);active?this.classList.add(v):this.classList.remove(v);return active},contains:v=>this.className.split(' ').includes(v)}}
 append(...nodes){for(const node of nodes.filter(x=>x!=null)){if(node instanceof Element){node.parentNode=this;}this.children.push(node)}}
 replaceChildren(...nodes){for(const c of this.children)if(c instanceof Element)c.parentNode=null;this.children=[];this.append(...nodes)}
 before(node){if(this.parentNode){const index=this.parentNode.children.indexOf(this);this.parentNode.children.splice(index,0,node);node.parentNode=this.parentNode}}
 after(node){if(this.parentNode){const index=this.parentNode.children.indexOf(this);this.parentNode.children.splice(index+1,0,node);node.parentNode=this.parentNode}}
 remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null}}
 setAttribute(k,v){this.attributes[k]=String(v);if(k==='name')this.name=String(v)}
 getAttribute(k){return this.attributes[k]??null}
 hasAttribute(k){return k==='open'?this.open:k==='hidden'?this.hidden:Object.hasOwn(this.attributes,k)}
 toggleAttribute(k,force){const next=force??!this.hasAttribute(k);next?this.setAttribute(k,''):this.removeAttribute(k);return next}
 removeAttribute(k){delete this.attributes[k]}
 addEventListener(k,v){(this.events[k]??=[]).push(v)}
 dispatch(k,details={}){const event={stopPropagation(){},preventDefault(){},target:this,...details};for(const fn of this.events[k]||[])fn(event);if(typeof this['on'+k]==='function')this['on'+k](event)}
 click(){this.dispatch('click');if(this.tagName==='summary'&&this.parentNode?.tagName==='details')this.parentNode.open=!this.parentNode.open}
 get open(){return this._open}
 set open(v){const next=Boolean(v);if(next===this._open)return;this._open=next;this.dispatch('toggle')}
 get childElementCount(){return this.children.filter(c=>c instanceof Element).length}
 get previousElementSibling(){if(!this.parentNode)return null;let c=this.parentNode.children;return c[c.indexOf(this)-1]??null}
 get isConnected(){return true}
 get offsetHeight(){return this.height||48}
 getBoundingClientRect(){return this.rect||{height:this.height,bottom:this.height,top:0,left:0,right:0,width:0}}
 cloneNode(deep){const n=new Element(this.tagName);n.className=this.className;n.textContent=this.textContent;if(deep)n.append(...this.children.map(c=>c instanceof Element?c.cloneNode(true):c));return n}
 setPointerCapture(id){this.captured=id}
 hasPointerCapture(id){return this.captured===id}
 releasePointerCapture(id){if(this.captured===id)this.captured=null}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null}
 querySelectorAll(selector){return descendants(this,x=>matches(x,selector))}
}
function descendants(node,predicate){let ret=[];for(const c of node.children||[]){if(!(c instanceof Element))continue;if(predicate(c))ret.push(c);ret.push(...descendants(c,predicate))}return ret}
function matches(n,selector){
 if(selector.includes(','))return selector.split(',').some(s=>matches(n,s.trim()));
 for(const match of selector.matchAll(/:not\(\[([^\]]+)\]\)/g))if(n.hasAttribute(match[1]))return false;
 selector=selector.replace(/:not\(\[[^\]]+\]\)/g,'');
 for(const m of selector.matchAll(/\[([^=\]]+)(?:=["']?([^\]"']+)["']?)?\]/g)){if(m[2]!==undefined){if(n.getAttribute(m[1])!==m[2])return false}else if(!n.hasAttribute(m[1]))return false}
 selector=selector.replace(/\[[^\]]+\]/g,'');
 for(const m of selector.matchAll(/\.([\w-]+)/g))if(!n.classList.contains(m[1]))return false;
 let id=selector.match(/#([\w-]+)/);if(id&&n.id!==id[1])return false;
 let tag=selector.match(/^([a-z]+)\b/);if(tag&&n.tagName!==tag[1])return false;
 return true;
}
const nodes=new Map(['#main','#import','#pdfimport','#theme','#settings-top','body > header'].map(id=>[id,new Element('div')]));
const mainNode=nodes.get('#main');const headerNode=nodes.get('body > header');headerNode.height=112;
const document={
 querySelector:q=>nodes.get(q)||mainNode.querySelector(q)||null,querySelectorAll:q=>q==='nav button'?[]:mainNode.querySelectorAll(q),
 createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),createTextNode:t=>String(t),documentElement:new Element('html'),body:new Element('body'),addEventListener(){},
 getElementById:id=>mainNode.querySelector('#'+id)
};
const persisted=new Map(),localStorage={getItem:k=>persisted.get(k)??null,setItem:(k,v)=>persisted.set(k,v)};
let resize;
const pack=JSON.parse(fs.readFileSync('nihongo-benkyo/lessons.json','utf8'));
const context={document,localStorage,navigator:{serviceWorker:null},window:{scrollTo(){},scrollY:0,addEventListener(){}},ResizeObserver:class{constructor(fn){resize=fn}observe(){}},console,pack,assert,setTimeout,clearTimeout,URL,Blob,TextDecoder,requestAnimationFrame:()=>{},indexedDB:{}};
vm.createContext(context);
const app=fs.readFileSync('nihongo-benkyo/app.js','utf8');
const start=app.indexOf('// Show the device');
const tests=`
lessons=resolveLessonPack(pack);
assert.equal(lessons.length,20);
assert.equal(lessons.flatMap(l=>l.exercises).length,287);
const removed=new Set(["word-0115","word-0116","word-0117","word-0118"]);
assert(!entries("words",lessons).some(w=>removed.has(w.id)));
let rendered=0;
for(const scope of ['all',...lessons.map(l=>String(l.id))]){
 prefs.scope=scope;
 for(const mode of ['type','topic','list']){
  activeVocabularyModes.delete(scope);save(vocabularyModeKey(scope),mode);
  assert.equal(vocabularyMode(),mode);
  view='words';search='';render();
  assert.equal(main.querySelectorAll('.controls').length,1);
  const cards=main.querySelectorAll('.vocabulary-word');
  const expected=mergeVocabularyVariants(entries('words'));
  assert.equal(cards.length,expected.length,"Missing word groups "+scope+" "+mode);
  assert.equal(expected.flatMap(variantMembers).length,entries('words').length);
  rendered++;
 }
 view='sentences';search='';render();
 assert(main.querySelector('.assessment-filters'));assert(main.querySelector('.english-eye'));
}
console.log('PASS: '+rendered+' vocabulary views and 21 sentence lists; every word is represented in its group.');
// Real content: notes and all grammar/review/practice routes.
for(const l of lessons){
 currentLesson=l.id;prefs.scope=String(l.id);view='notes';render();
 assert(main.querySelector('.study-material-back-bar'));
 const sections=main.querySelectorAll('.assessment-section');
 assert.equal(sections.length,3,"Notes section count lesson "+l.id);
 assert.equal(sections[2].querySelectorAll('.card').length,l.exercises.length);
 assert.equal(sections[0].querySelectorAll('.card').length,l.sentences.length);
 for(const tab of ['lesson','particles','verbs']){grammarTab=tab;view='grammar';render();assert(main.childElementCount>0)}
}
console.log('PASS: all 20 study material pages, all 60 grammar tabs and every exercise/answer displayed.');
// Every provided rōmaji token is honored; all applicable verbs yield 4 correct polite forms.
let readingsVerified=0,verbVerified=0,adjectiveVerified=0;
const adjectiveBaseByPrefix=[
 ["おいし","oishii"],["おもしろ","omoshiroi"],["面白","omoshiroi"],["つまらな","tsumaranai"],
 ["まず","mazui"],["むずかし","muzukashii"],["難し","muzukashii"],["やさし","yasashii"],["易し","yasashii"],
 ["いい","ii"],["よ","ii"],["古","furui"],["大き","ōkii"],["安","yasui"],["寒","samui"],["小さ","chiisai"],
 ["悪","warui"],["新し","atarashii"],["暑","atsui"],["暖か","atatakai"],["涼し","suzushii"],["短","mijikai"],["長","nagai"],["高","takai"],
 ["お元気","ogenki"],["お好き","osuki"],["おすき","osuki"],["きれい","kirei"],["しずか","shizuka"],["静か","shizuka"],
 ["すき","suki"],["にぎやか","nigiyaka"],["元気","genki"],["大好き","daisuki"],["好き","suki"],["大嫌い","daikirai"],["嫌い","kirai"],["だめ","dame"]
];
function checkData(x){
 if(!x||typeof x!=="object")return;
 if(Array.isArray(x)){for(const y of x)checkData(y);return}
 if(x.tokens&&x.romajiTokens&&typeof x.romaji==="string"){
  const aligned=sentenceReadings(x);
  assert.equal(aligned?.length,x.tokens.length,JSON.stringify(x.tokens));
  for(const [i,[jp,type]] of x.tokens.entries()){
   assert(aligned[i]?.trim(),"Empty reading "+jp);
   if(type==="verb"||type==="suruverb"){const forms=sentenceVerbForms(jp,aligned[i],type);assert.equal(forms.length,4,"Unresolved "+jp+" "+aligned[i]);verbVerified++}
   if(type==="adj"||type==="na"){
    const forms=sentenceAdjectiveForms(jp,aligned[i],type);
    assert.equal(forms.length,4,"Unresolved adjective "+jp+" "+aligned[i]);
    const expected=adjectiveBaseByPrefix.find(([prefix])=>jp.startsWith(prefix));
    assert(expected,"Missing independent expected headword: "+jp);
    assert.equal(forms[0].ro,expected[1]+" desu","Incorrect headword for "+jp);
    assert(forms.every(f=>f.jp&&f.ro&&f.plainJp&&f.plain));
    adjectiveVerified++;
   }
  }
  readingsVerified++;
 }
 for(const v of Object.values(x))if(typeof v==="object")checkData(v);
}
checkData(pack.lessons);
assert.deepEqual(Array.from(sentenceVerbForms("行きました","ikimashita","verb"),x=>x.ro),["ikimasu","ikimasen","ikimashita","ikimasen deshita"]);
assert.deepEqual(Array.from(sentenceVerbForms("勉強しませんでした","benkyō shimasen deshita","suruverb"),x=>x.ro),["benkyō shimasu","benkyō shimasen","benkyō shimashita","benkyō shimasen deshita"]);
const compound=lessons[0].sentences.find(s=>s.jp==="どうぞよろしくお願いします");
assert.deepEqual(Array.from(sentenceReadings(compound)),["dōzo","yoroshiku","onegai shimasu"]);
console.log('PASS: '+readingsVerified+' sentence readings, '+verbVerified+' verb occurrences, including compound and irregular forms.');
assert.equal(adjectiveVerified,703);
for(const word of pack.vocabulary.filter(w=>w.type==="adj"||w.type==="na")){
 const expected=wordForms(word);
 for(const form of expected){
  for(const [jp,ro] of [[form.jp,form.ro],[form.plainJp,form.plain]]){
   const regenerated=sentenceAdjectiveForms(jp,ro,word.type);
   assert.deepEqual(Array.from(regenerated,f=>[f.jp,f.ro,f.plainJp,f.plain]),Array.from(expected,f=>[f.jp,f.ro,f.plainJp,f.plain]),"Round trip: "+jp+" "+ro);
  }
 }
}
assert.deepEqual(Array.from(sentenceAdjectiveForms("おいしくなかった","oishikunakatta","adj"),f=>f.plain),["oishii","oishikunai","oishikatta","oishikunakatta"]);
assert.deepEqual(Array.from(sentenceAdjectiveForms("よかった","yokatta","adj"),f=>f.plain),["ii","yokunai","yokatta","yokunakatta"]);
assert.deepEqual(Array.from(sentenceAdjectiveForms("静かな","shizuka na","na"),f=>f.plain),["shizuka da","shizuka ja nai","shizuka datta","shizuka ja nakatta"]);
console.log('PASS: '+adjectiveVerified+' adjective occurrences from all 20 lessons, every vocabulary adjective and polite/casual round trips.');
// Reproduce the exact Lesson 20 vocabulary example from the user's screenshot.
const dish=lessons[19].words.find(w=>w.jp==="料理");
const dishExample=lessons[19].sentences.find(s=>s.jp==="この料理はおいしくなかったです");
assert(dish&&dishExample);
main.replaceChildren(wordExampleContent([{sentence:dishExample,matches:new Set([1]),lesson:20}]));
let adjectiveButton=main.querySelector(".sentence-adjective-button");
assert(adjectiveButton);assert.equal(adjectiveButton.getAttribute("aria-label"),"Show forms of oishikunakatta");
adjectiveButton.click();
let adjectivePanel=main.querySelector(".sentence-verb-panel");
assert.equal(adjectivePanel.querySelector(".sentence-verb-heading").textContent,"Adjective forms");
assert.equal(adjectivePanel.querySelectorAll(".sentence-verb-row").length,4);
let register=adjectivePanel.querySelector(".sentence-adjective-register");
assert.equal(register.querySelectorAll("button")[0].getAttribute("aria-pressed"),"true");
assert.equal(adjectivePanel.querySelectorAll(".sentence-verb-row")[0].querySelector(".token").textContent,"oishii desu");
register.querySelectorAll("button")[1].click();
assert.equal(register.querySelectorAll("button")[1].getAttribute("aria-pressed"),"true");
assert.deepEqual(Array.from(adjectivePanel.querySelectorAll(".sentence-verb-row"),r=>r.querySelector(".token").textContent),["oishii","oishikunai","oishikatta","oishikunakatta"]);
let copula=main.querySelectorAll(".sentence-verb-button").find(b=>b!==adjectiveButton);
copula.click();assert.equal(adjectiveButton.getAttribute("aria-expanded"),"false");
assert.equal(main.querySelector(".sentence-verb-heading").textContent,"Verb forms");
adjectiveButton.click();assert.equal(copula.getAttribute("aria-expanded"),"false");
adjectiveButton.click();assert(adjectivePanel.hidden);
main.replaceChildren(sentenceLine(dishExample,null,false));
assert(!main.querySelector(".sentence-adjective-button"),"Do not give away quiz answers");
console.log('PASS: exact Lesson 20 example, Polite/Casual buttons, mutually exclusive verb/adjective panel, close and quiz behavior.');
// Exercise filter and status controls, plus eye and verb toggles.
currentLesson=5;prefs.scope="5";view="notes";render();
let sections=main.querySelectorAll('.assessment-section');
let ex=sections[2],exCards=ex.querySelectorAll('.card');
const first=exCards[0];first.querySelector('.assessment-review').click();
assert.equal(first.querySelector('.assessment-review').getAttribute('aria-pressed'),'true');
assert(JSON.parse(localStorage.getItem('benkyo-pro:nb.studyResults')));
ex.querySelectorAll('.assessment-filter')[1].click();
assert.equal(ex.querySelectorAll('.card').length,1);
ex.querySelector('.assessment-known').click();assert.equal(ex.querySelectorAll('.card').length,0);
ex.querySelectorAll('.assessment-filter')[2].click();assert.equal(ex.querySelectorAll('.card').length,1);
view='notes';render();sections=main.querySelectorAll('.assessment-section');ex=sections[2];
ex.querySelectorAll('.assessment-filter')[2].click();assert.equal(ex.querySelectorAll('.card').length,1);
let sentenceCard=sections[0].querySelector('.card');
const eye=sentenceCard.querySelector('.english-eye'),translation=sentenceCard.querySelector('.english-translation');
assert(translation.hidden);eye.click();assert(!translation.hidden);eye.click();assert(translation.hidden);
let verb=sentenceCard.querySelector('.sentence-verb-button');assert(verb);verb.click();
assert.equal(verb.getAttribute('aria-expanded'),'true');
assert.equal(sentenceCard.querySelectorAll('.sentence-verb-row').length,4);
let secondCard=sections[0].querySelectorAll('.card')[1];
let other=secondCard.querySelector('.sentence-verb-button');other.click();
assert.equal(verb.getAttribute('aria-expanded'),'false');assert(sentenceCard.querySelector('.sentence-verb-panel').hidden);
assert.equal(other.getAttribute('aria-expanded'),'true');other.click();
assert.equal(other.getAttribute('aria-expanded'),'false');
sentenceCard.querySelector('.assessment-known').click();
assert(known[sentenceKey(lessons[4].sentences[0])]);
console.log('PASS: English eyes, verb tap/close, red/green marks, filtering, re-render persistence, sentence progress.');
// Related vocabulary: all members found when searching one variant, exactly one opened card.
prefs.scope='all';view='words';save(vocabularyModeKey('all'),'list');activeVocabularyModes.delete('all');search='otearai';render();
assert.equal(main.querySelectorAll('.vocabulary-word').length,1);
let restroom=main.querySelector('.vocabulary-word');restroom.open=true;
assert.equal(restroom.querySelectorAll('.variant-row').length,2);
restroom.querySelectorAll('.variant-learn')[0].click();
assert(known['word:トイレ']);restroom.querySelector('.vocabulary-learn').click();
assert(known['word:トイレ']&&known['word:お手洗い']);
search='mother';drawList('words');
let motherCards=main.querySelectorAll('.vocabulary-word');
assert(motherCards.length>1);
motherCards[0].open=true;motherCards[1].open=true;
assert.equal(main.querySelectorAll('.vocabulary-word[open]').length,1);
const mother=mergeVocabularyVariants(entries("words")).find(w=>w.variantGroup==="mother");
assert.equal(mother.variantMembers.length,4);
assert.deepEqual(Array.from(mother.variantMembers,w=>w.romaji),["hahaoya","haha","okāsan","kāchan"]);
console.log('PASS: related words, full family variants, individual/whole group learned state, exclusive open card.');
// Data persists across user sessions: localStorage is separate from the pack.
assert.equal(document.documentElement.styles["--nb-header-height"],"112px");
assert(main.querySelector('.study-material-back-bar'));
console.log('PASS: sticky Back and saved state.');
let counts={word:0,builder:0,cloze:0,conversation:0,transform:0};
for(const lesson of lessons){
 const pool=interactivePools([lesson]);
 for(const name of Object.keys(counts))counts[name]+=pool[name].length;
 assert(pool.builder.length>0&&pool.cloze.length>0&&pool.word.length>0,"Missing activity for lesson "+lesson.id);
 for(const q of pool.builder)assert(interactiveModelMatch(q,q.tokens.map((_,i)=>i)));
 for(const q of pool.cloze){
  const options=interactiveClozeOptions(q,pool.tokens);
  assert.equal(options.length,4,"Insufficient distractors: "+q.recordKey);
  assert.equal(new Set(options.map(t=>blankNorm(t[2]))).size,4);
  assert.equal(options.filter(t=>blankNorm(t[2])===blankNorm(q.tokens[q.missing][2])).length,1);
 }
 for(const q of pool.transform)assert(q.variants.every(v=>interactiveTokens(v)));
}
console.log("PASS: interactive exercises across every lesson: "+JSON.stringify(counts));
openInteractive("20","lesson");
assert(main.querySelector(".interactive-daily"));assert.equal(main.querySelectorAll(".interactive-tile").length,4);
startInteractive("builder");let session=interactiveSession;
let q=session.queue[0];
assert(q.tokens.length>=2&&session.current.order.length===q.tokens.length);
function clickText(text){const button=main.querySelectorAll("button").find(b=>b.textContent===text);assert(button,"Button missing: "+text);button.click()}
function buildCurrent(){
 const q=session.queue[session.index];
 for(let i=0;i<q.tokens.length;i++){
  const available=session.current.order.filter(n=>!session.current.chosen.includes(n));
  main.querySelector(".interactive-bank").querySelectorAll(".interactive-chip")[available.indexOf(i)].click();
 }
}
buildCurrent();
clickText("Undo");assert.equal(session.current.chosen.length,q.tokens.length-1);
const available=session.current.order.filter(n=>!session.current.chosen.includes(n));
main.querySelector(".interactive-bank").querySelectorAll(".interactive-chip")[available.indexOf(q.tokens.length-1)].click();
clickText("Check sentence");assert.equal(session.correct,1);assert.equal(interactiveRecords[q.recordKey].last,"known");
assert.equal(studyResults[q.resultKey],"known");
recordInteractive(true);assert.equal(session.answered,1,"Double counting");
clickText("Next question →");assert.equal(session.index,1);
q=session.queue[1];clickText("Show model answer");assert.equal(interactiveRecords[q.recordKey].last,"review");assert.equal(studyResults[q.resultKey],"review");
const reviewKey=q.recordKey;
assert(JSON.parse(localStorage.getItem("benkyo-pro:nb.interactiveRecords"))[reviewKey]);
startInteractive("cloze");session=interactiveSession;q=session.queue[0];
const correctIndex=session.current.options.findIndex(t=>blankNorm(t[2])===blankNorm(q.tokens[q.missing][2]));
main.querySelectorAll(".interactive-choice")[correctIndex].click();
assert.equal(session.correct,1);
startInteractive("daily");session=interactiveSession;assert.equal(session.queue.length,25);
assert(session.queue.some(q=>q.recordKey===reviewKey),"Red-marked item not returned in daily practice");
assert.equal(new Set(session.queue.map(q=>q.recordKey)).size,25);
assert.equal(new Set(session.queue.map(q=>q.signature)).size,25);
assert(session.queue.some(q=>q.kind==="word")&&session.queue.some(q=>q.kind==="builder")&&session.queue.some(q=>q.kind==="cloze"));
for(let n=0;n<session.queue.length;n++){
 q=session.queue[n];
 if(q.kind==="word"){clickText("Reveal meaning");clickText("✓ I know it")}
 else if(q.kind==="cloze"){
  const i=session.current.options.findIndex(t=>blankNorm(t[2])===blankNorm(q.tokens[q.missing][2]));
  main.querySelectorAll(".interactive-choice")[i].click();
 }else{buildCurrent();clickText("Check sentence")}
 clickText("Next question →");
}
assert.equal(session.correct,25);assert.equal(interactiveStats[interactiveDate()].dailyAnswered,25);
startInteractive("transform");assert(interactiveTransform.items.length>0);
for(let i=0;i<4;i++){main.querySelector(".interactive-transform-buttons").querySelectorAll("button")[i].click();assert.equal(interactiveTransform.form,i)}
startInteractive("conversation");assert(interactiveSession.queue.length>0);assert(main.querySelector(".english-eye"));assert(main.querySelector(".interactive-bank"));
console.log("PASS: Builder taps/undo/check, cloze, daily 25-question round, review persistence, transform controls, conversation.");
// Exactly the screenshot sentence: insert missing words at the beginning, not at the end.
const reorderQ=interactivePools([lessons[19]]).builder.find(q=>q.sentence.en==="Will you go to the park?");
assert(reorderQ);
const model=reorderQ.tokens.map((_,i)=>i);
assert.equal(model.length,4);
function initReorder(chosen){
 interactiveSession={mode:"builder",queue:[reorderQ],pool:[],index:0,correct:0,answered:0,skipped:0,current:{chosen:[...chosen],order:model,editHistory:[],builderActive:null,builderAnnouncement:"",result:null}};
 interactiveTransform=null;view="interactive";render();return interactiveSession.current;
}
let edit=initReorder([2,3]);
function placed(id){return main.querySelectorAll(".chosen-chip").find(b=>Number(b.dataset.builderId)===id)}
function availableCard(id){return main.querySelector(".interactive-bank").querySelectorAll(".interactive-chip").find(b=>Number(b.dataset.builderId)===id)}
placed(2).click();availableCard(0).click();assert.deepEqual(Array.from(edit.chosen),[0,2,3]);
placed(2).click();availableCard(1).click();assert.deepEqual(Array.from(edit.chosen),[0,1,2,3]);
assert(interactiveModelMatch(reorderQ,edit.chosen));
placed(0).click();placed(2).click();assert.deepEqual(Array.from(edit.chosen),[1,2,0,3]);
clickText("Undo");assert.deepEqual(Array.from(edit.chosen),[0,1,2,3]);
placed(3).click();main.querySelectorAll(".builder-move-button")[0].click();assert.deepEqual(Array.from(edit.chosen),[0,1,3,2]);
main.querySelectorAll(".builder-move-button")[1].click();assert.deepEqual(Array.from(edit.chosen),[0,1,2,3]);
main.querySelector(".builder-return-button").click();assert.deepEqual(Array.from(edit.chosen),[0,1,2]);
clickText("Undo");assert.deepEqual(Array.from(edit.chosen),[0,1,2,3]);
clickText("Clear");assert.equal(edit.chosen.length,0);clickText("Undo");assert.deepEqual(Array.from(edit.chosen),[0,1,2,3]);
assert.equal(interactiveSession.answered,0);
function setBuilderRects(){
 const tray=main.querySelector(".interactive-tray"),bank=main.querySelector(".interactive-bank");
 tray.rect={left:0,right:300,top:0,bottom:160,width:300,height:160};
 bank.rect={left:0,right:300,top:180,bottom:255,width:300,height:75};
 const block=(left,top)=>({left,right:left+75,top,bottom:top+50,width:75,height:50});
 tray.querySelectorAll(".chosen-chip").forEach((b,i)=>{b.rect=block(10+(i%2)*90,10+Math.floor(i/2)*70)});
 bank.querySelectorAll(".interactive-chip").forEach((b,i)=>{b.rect=block(10+i*90,190)});
}
function dragCard(button,x,y,cancel=false){
 const from=button.getBoundingClientRect(),e={pointerId:1,isPrimary:true,button:0,clientX:from.left+20,clientY:from.top+20};
 button.dispatch("pointerdown",e);
 button.dispatch("pointermove",{...e,clientX:x,clientY:y});
 assert(document.body.querySelector(".builder-drag-ghost"),"Drag didn't begin");
 button.dispatch(cancel?"pointercancel":"pointerup",{...e,clientX:x,clientY:y});
 assert(!document.body.querySelector(".builder-drag-ghost"),"Drag ghost leaked");
}
edit=initReorder([2,3]);setBuilderRects();
dragCard(availableCard(0),13,35);assert.deepEqual(Array.from(edit.chosen),[0,2,3]);
setBuilderRects();dragCard(availableCard(1),102,35);assert.deepEqual(Array.from(edit.chosen),[0,1,2,3]);
setBuilderRects();dragCard(placed(3),13,35);assert.deepEqual(Array.from(edit.chosen),[3,0,1,2]);
setBuilderRects();dragCard(placed(3),200,210);assert.deepEqual(Array.from(edit.chosen),[0,1,2]);
setBuilderRects();dragCard(placed(0),200,125,true);assert.deepEqual(Array.from(edit.chosen),[0,1,2]);
setBuilderRects();dragCard(placed(0),500,500);assert.deepEqual(Array.from(edit.chosen),[0,1,2]);
setBuilderRects();dragCard(availableCard(3),220,105);assert.deepEqual(Array.from(edit.chosen),[0,1,2,3]);
assert(interactiveModelMatch(reorderQ,edit.chosen));
assert.equal(interactiveSession.answered,0);
assert.equal(builderBoundary([{left:0,right:50,top:0,bottom:50},{left:60,right:110,top:0,bottom:50},{left:0,right:50,top:60,bottom:110}],1,85),2);
assert.equal(builderBoundary([{left:0,right:50,top:0,bottom:50},{left:60,right:110,top:0,bottom:50}],95,30),2);
// Repeated tokens must be moved by their unique position IDs.
const repeat={chosen:[0,1,2],editHistory:[],result:null,builderActive:null};
builderPlace(repeat,2,0);assert.deepEqual(Array.from(repeat.chosen),[2,0,1]);
builderUndo(repeat);assert.deepEqual(Array.from(repeat.chosen),[0,1,2]);
console.log("PASS: exact park sentence; tap insertion at beginning/middle; selected-card moves, arrows, bank return, undo/clear; simulated pointer drag from bank/tray, wrap, cancel/outside and no progress changes.");
// New home and guided path are real, not static mockups.
view="lessons";render();
assert(main.querySelector(".pro-lesson-hero"));assert.equal(main.querySelectorAll(".pro-lesson-card").length,20);
assert.equal(main.querySelectorAll(".pro-action").length,2);
main.querySelector(".pro-lesson-card").click();
assert.equal(view,"lesson");assert.equal(currentLesson,1);assert(main.querySelector(".pro-lesson-hero"));assert.equal(main.querySelectorAll(".pro-step").length,4);assert.equal(main.querySelectorAll(".pro-explore-grid .pro-action").length||main.querySelector(".pro-explore-grid").querySelectorAll(".pro-action").length,6);
for(const lesson of lessons){
 const queue=interactiveQueue("guided",interactivePools([lesson]));
 assert.equal(queue.length,12,"Guided items for "+lesson.id);
 assert.deepEqual(Array.from(new Set(queue.map(q=>q.stage))),[0,1,2,3]);
 assert.equal(new Set(queue.map(q=>q.signature)).size,12);
}
proStartStudy(20);
assert.equal(interactiveSession.mode,"guided");
assert.equal(interactiveSession.queue.length,12);
assert(main.querySelector(".pro-session-stages"));
let guided=interactiveSession;
for(let n=0;n<guided.queue.length;n++){
 const q=guided.queue[n];assert.equal(q.lesson,20);assert(main.querySelector(".pro-session-stage.active"));
 if(q.kind==="word"){clickText("Reveal meaning");clickText("✓ I know it")}
 else if(q.kind==="read"){clickText("Reveal meaning");clickText("✓ I understood")}
 else if(q.kind==="cloze"){
  const i=guided.current.options.findIndex(t=>blankNorm(t[2])===blankNorm(q.tokens[q.missing][2]));
  main.querySelectorAll(".interactive-choice")[i].click();
 }else{
  for(let i=0;i<q.tokens.length;i++){
   const ids=guided.current.order.filter(n=>!guided.current.chosen.includes(n));
   main.querySelector(".interactive-bank").querySelectorAll(".interactive-chip")[ids.indexOf(i)].click();
  }
  clickText("Check sentence");
 }
 clickText("Next question →");
}
assert.equal(guided.correct,12);assert.equal(guided.answered,12);
clickText("Back to study");assert.equal(view,"lesson");
main.querySelectorAll(".pro-step")[3].click();assert(interactiveSession.queue.every(q=>q.stage===3));
view="progress";render();assert(main.querySelector(".pro-progress-hero"));assert.equal(main.querySelectorAll(".pro-week-column").length,7);assert.equal(main.querySelectorAll(".pro-metric").length,2);
openInteractive("all");assert.equal(main.querySelectorAll(".interactive-tile").length,4);
view="review";reviewStarted=false;render();assert(main.querySelector(".pro-action"));
console.log("PASS: redesigned home, lesson detail, dashboard, Builder, Review; guided 12-item sessions across all 20 lessons, stage selection and full round.");
const oldProgress={format:"nihongo-progress-v1",known:{"word:imported-test":true},studyResults:{'["sentence",1,"imported-test"]':"review"},reviewRecords:{"word:imported-test":{due:123456,interval:2}},interactiveStats:{"2026-08-01":{answered:3,correct:2,dailyAnswered:3}}};
assert.equal(importProProgress(oldProgress),3);
assert(known["word:imported-test"]&&known["word:トイレ"]);
assert.equal(studyResults['["sentence",1,"imported-test"]'],"review");
assert.equal(importProProgress(oldProgress),0);
assert.throws(()=>importProProgress({format:"unrelated"}));
console.log("PASS: original progress export merges safely, duplicate import is idempotent.");




`;
vm.runInContext(app.slice(0,start)+tests+'})();',context,{timeout:120000});
headerNode.height=136;resize();assert.equal(document.documentElement.styles['--nb-header-height'],'136px');
vm.runInContext(app.slice(0,start)+`
lessons=resolveLessonPack(pack);
currentLesson=5;prefs.scope="5";view="notes";render();
const exercise=main.querySelectorAll(".assessment-section")[2];
exercise.querySelectorAll(".assessment-filter")[2].click();
assert.equal(exercise.querySelectorAll(".card").length,1);
assert(known["word:トイレ"]&&known["word:お手洗い"]);
assert(known[sentenceKey(lessons[4].sentences[0])]);
assert(Object.keys(interactiveRecords).length>=25);assert.equal(interactiveStats[interactiveDate()].dailyAnswered,25);
console.log("PASS: knowledge, interactive practice history, daily progress and exercise status restored after a fresh app runtime.");
})();`,context,{timeout:30000});
