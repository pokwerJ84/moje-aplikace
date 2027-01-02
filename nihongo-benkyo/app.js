(()=>{"use strict";
const $=s=>document.querySelector(s), main=$("#main"), fileInput=$("#import"), pdfInput=$("#pdfimport");
const labels={noun:"Noun",verb:"Verb",suruverb:"Suru verb",adj:"I-adjective",na:"Na-adjective",time:"Time / number",suru:"Suru noun",adv:"Adverb",end:"Ending",part:"Particle",phrase:"Expression"};
const defaults={view:"lessons",scope:"all",romaji:true,english:true,theme:"light",practiceType:"words",direction:"jp",mode:"flash",onlyNew:false,sentenceSize:"big"};
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
let prefs={...defaults,...load("nb.prefs",{})},known=load("nb.known",{}),lessons=[],db=null,view="lessons",search="",index=0,deck=[],flipped=false,selected=-1,choices=[],score=0,attempts=0,readerId=0,pageIndex=0,pdfURL="",pdfTarget=0,notice="",busy=false;
const replacedSentences={
  "ヤルダです":"田中です",
  "ヤルダと申します":"田中と申します",
  "ヤルダと呼んでください":"田中と呼んでください",
  "チェコです":"アメリカです",
  "チェコ人ですか":"アメリカ人ですか",
  "はいチェコ人です":"はいアメリカ人です",
  "チェコ人です":"アメリカ人です",
  "チェコから参りました":"アメリカから参りました",
  "私はチェコ人です":"私はアメリカ人です",
  "チェコ出身です":"アメリカ出身です"
};
let migratedProgress=false;
for(const [previous,current] of Object.entries(replacedSentences)){
  const key="sentence:"+previous;
  if(!known[key])continue;
  known["sentence:"+current]=true;
  delete known[key];
  migratedProgress=true;
}
if(migratedProgress)save("nb.known",known);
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
const removedVocabularyIds=new Set(["word-0115","word-0116","word-0117","word-0118"]);
const entries=(kind,ls=chosen())=>{const seen=new Set(),out=[];for(const l of ls)for(const item of (kind==="sentences"?l.sentences:l.words)){if(kind==="words"&&removedVocabularyIds.has(item.id))continue;const x={...item,kind,lesson:l.id},k=key(x);if(!seen.has(k)){seen.add(k);out.push(x)}}return out};
const progress=(ls=chosen())=>{let a=entries("words",ls),b=entries("sentences",ls);return {words:a.length,learned:a.filter(w=>known[key(w)]).length,sentences:b.length,slearned:b.filter(s=>known[key(s)]).length}};
const mark=(x,value)=>{if(value)known[key(x)]=true;else delete known[key(x)];if(!save("nb.known",known))notice="Progress could not be saved on this device."};
const toggle=x=>{mark(x,!known[key(x)]);render()};
const bar=(n,t)=>{let d=el("div","bar"),i=el("i");i.style.width=(t?100*n/t:0)+"%";d.append(i);return d};
const token=(text,type)=>{const t=el("span","token "+(labels[type]?type:"phrase"));t.lang="ja";t.dataset.p=text;if(type==="suruverb"){let m=text.match(/^(.+?)(する|します|しました|しませんでした|しません|しましょう|して)$/);if(m){t.append(el("span","inset",m[1]),document.createTextNode(m[2]));return t}}t.textContent=text;return t};
const studyToken=(jp,type,ro,showJapanese=true)=>{if(!prefs.romaji||!ro)return token(jp,type);const shape=token(jp,type);shape.lang="ja-Latn";shape.replaceChildren();if(type==="suruverb"){const m=ro.match(/^(.+?)\s+(shimasu|shimashita|shimasen deshita|shimasen|shimashō|suru|shite)$/i);if(m)shape.append(el("span","inset",m[1]),el("span","suru-suffix",m[2]));else shape.textContent=ro}else shape.textContent=ro;shape.classList.add("roman-token");if(!showJapanese)return shape;let below=el("span","token-jp",jp);below.lang="ja";return add(el("span","token-pair"),shape,below)};
const wordCard=x=>studyToken(x.jp,x.type,x.romaji);
const compoundParticleReadings={
  "へも":"e mo","にも":"ni mo","でも":"de mo","とも":"to mo","をも":"o mo",
  "には":"ni wa","では":"de wa","とは":"to wa","からも":"kara mo","までは":"made wa"
};
const multiwordSentenceReadings={
  "呼んでください":"yonde kudasai","住んでいます":"sunde imasu",
  "おめでとうございます":"omedetō gozaimasu","ありがとうございます":"arigatō gozaimasu",
  "おはようございます":"ohayō gozaimasu","ではありません":"de wa arimasen",
  "じゃありません":"ja arimasen","ではありませんでした":"de wa arimasen deshita",
  "じゃありませんでした":"ja arimasen deshita"
};
function sentenceReadings(sentence,form=null){
  const tokens=sentence.tokens;
  const explicit=token=>typeof token[2]==="string"?token[2].trim():"";
  if(tokens.every(explicit))return tokens.map(explicit);
  const source=sentence.romajiTokens;
  if(Array.isArray(source)&&source.length===tokens.length&&source.every(t=>typeof t?.[0]==="string"&&t[0].trim())){
    return tokens.map((token,index)=>explicit(token)||source[index][0].trim().replace(/^[.,!?。！？、]+|[.,!?。！？、]+$/g,"").toLowerCase());
  }
  const words=sentence.romaji.toLowerCase().replace(/[.,!?。！？、]/g," ").trim().split(/\s+/);
  if(tokens.length===1)return [words.join(" ")];
  let offset=0;
  const readings=[];
  for(const token of tokens){
    const [jp,type]=token;
    const lookup=type==="part"?compoundParticleReadings:multiwordSentenceReadings;
    const known=explicit(token)||(form&&exampleSpelling(jp)===form.jp?form.ro:
      Object.hasOwn(lookup,jp)?lookup[jp]:null);
    const compoundVerb=/^(?:勉強|料理|食事|仕事|買い物|掃除|運動|練習|散歩|洗濯|電話|旅行|結婚|紹介|説明|予約|質問|連絡|確認|復習|予習|宿題)し(?:ます|ました|ません(?:でした)?|ましょう)$/u.test(jp);
    const negativePast=jp.endsWith("ませんでした");
    const size=known?known.trim().split(/\s+/).length:1+Number(Boolean(compoundVerb))+Number(negativePast);
    const segment=words.slice(offset,offset+size).join(" ");
    if(!segment||(known&&normalize(segment)!==normalize(known)))return null;
    readings.push(segment);
    offset+=size;
  }
  return offset===words.length?readings:null;
}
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
// Word details are resolved only when tapped. Never guess a translation
// from the whole sentence, or use a homophone with different spelling.
function sentenceWordLookup(jp,ro){
  const surface=exampleSpelling(jp),reading=blankNorm(ro||"");
  let best=null,score=0;
  for(const word of entries("words",lessons)){
    const exact=[word.jp,word.polite].flatMap(x=>dictionaryHead(x).split(/[／/]/)).some(x=>exampleSpelling(x)===surface);
    const kana=dictionaryHead(word.kana)===surface;
    if(!exact&&!kana)continue;
    const readingMatches=String(word.romaji||"").split(/[／/]/).some(x=>blankNorm(x)===reading);
    if(!exact&&!readingMatches)continue;
    const value=(exact?4:1)+(readingMatches?5:0);
    if(value>score){score=value;best=word}
  }
  return best;
}
const sentenceWordNotes={
  "子供":{meaning:"child / children",note:"Kodomo can refer to one child or several children. In kodomo ga futari imasu, futari indicates the number of children.",examples:[["子供~noun~kodomo|が~part~ga|います~verb~imasu","I have a child."]]},
  "子ども":{meaning:"child / children",note:"Another common spelling of 子供 (kodomo)."},
  "二人":{meaning:"two people",note:"Futari is the irregular counter for two people. Hitori means one person; for three or more, use forms such as sannin (three people).",related:[["一人","hitori","one person"],["三人","sannin","three people"]]},

  "おはようございます":{meaning:"Good morning (polite)",note:"A fixed greeting, not a verb to conjugate.",fixedExpression:true},
  "おやすみなさい":{meaning:"Good night",note:"A polite expression used when saying good night. Oyasumi is the casual version.",related:[["おやすみ","oyasumi","good night · casual"]],fixedExpression:true,examples:[["お母さん~noun~okāsan|おやすみなさい~phrase~oyasuminasai","Good night, Mum."]]},
  "こんばんは":{meaning:"Good evening",note:"A standard evening greeting.",fixedExpression:true},
  "また":{meaning:"again / see you again",note:"Mata means again. In mata ashita, it is part of the farewell 'See you tomorrow'.",examples:[["また~adv~mata|会いましょう~verb~aimashō","Let's meet again."],["また~adv~mata|来週~time~raishū","See you next week."]]},
  "明日":{meaning:"tomorrow",note:"Ashita means tomorrow in ordinary speech. For example, ashita ikimasu means I will go tomorrow."},
  "すみません":{meaning:"Excuse me / I'm sorry",note:"A common fixed polite expression used for apologies, getting someone's attention, and sometimes thanking someone for their trouble.",fixedExpression:true},

  "どちら":{meaning:"which / where (polite)",note:"A polite way to ask which one, which direction, or where. In お国はどちらですか, it asks which country someone is from.",related:[["どこ","doko","where · neutral"],["どっち","docchi","which / which way · casual"]]},
  "どこ":{meaning:"where",note:"A neutral question word for a location. Use dochira when asking more politely.",related:[["どちら","dochira","which / where · polite"]]},
  "どっち":{meaning:"which / which way (casual)",note:"A casual version of dochira. Usually asks which of two options or which direction.",related:[["どちら","dochira","which / where · polite"]]},
  "この":{meaning:"this (before a noun)",note:"Use kono directly before a noun, for example kono hon (this book)."},
  "その":{meaning:"that (before a noun)",note:"Refers to something near the listener or something just mentioned."},
  "あの":{meaning:"that over there (before a noun)",note:"Refers to something away from both speaker and listener."}
};
// Reference lists are independent of learned-word IDs and available offline.
const counterReferences={
  people:{title:"People · 1–10",suffix:"人",question:"何人",reading:"nan-nin",meaning:"How many people?",readings:"hitori futari san-nin yo-nin go-nin roku-nin nana-nin hachi-nin kyū-nin jū-nin".split(" "),special:[1,2,4]},
  dates:{title:"Days of the month · 1–31",suffix:"日",question:"何日",reading:"nan-nichi",meaning:"Which day of the month?",readings:"tsuitachi futsuka mikka yokka itsuka muika nanoka yōka kokonoka tōka jūichi-nichi jūni-nichi jūsan-nichi jūyokka jūgo-nichi jūroku-nichi jūshichi-nichi jūhachi-nichi jūku-nichi hatsuka nijūichi-nichi nijūni-nichi nijūsan-nichi nijūyokka nijūgo-nichi nijūroku-nichi nijūshichi-nichi nijūhachi-nichi nijūku-nichi sanjū-nichi sanjūichi-nichi".split(" "),special:[1,2,3,4,5,6,7,8,9,10,14,20,24]},
  age:{title:"Age · 1–20 years old",suffix:"歳",question:"何歳",reading:"nan-sai",meaning:"How old?",readings:"issai ni-sai san-sai yon-sai go-sai roku-sai nana-sai hassai kyū-sai jussai jūissai jūni-sai jūsan-sai jūyon-sai jūgo-sai jūroku-sai jūnana-sai jūhassai jūkyū-sai hatachi".split(" "),special:[1,8,10,11,18,20]}
};
function counterNumber(raw){
  if(/^\d+$/.test(raw))return Number(raw);
  const digits="〇一二三四五六七八九";
  if(raw==="十")return 10;
  if(raw.includes("十")){const [a,b]=raw.split("十");return (a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0)}
  return digits.indexOf(raw);
}
// Reference numbers are not extra learned-word IDs. Keep prices and counters distinct.
const numberDigits=["zero","ichi","ni","san","yon","go","roku","nana","hachi","kyū"];
const numberKanji="〇一二三四五六七八九";
const numberHundreds=["","hyaku","nihyaku","sanbyaku","yonhyaku","gohyaku","roppyaku","nanahyaku","happyaku","kyūhyaku"];
const numberThousands=["","sen","nisen","sanzen","yonsen","gosen","rokusen","nanasen","hassen","kyūsen"];
const specialNumbers=new Set([300,600,800,3000,8000]);
function numberReading(n){
  if(!Number.isInteger(n)||n<0||n>99999)return "";
  if(n<10)return numberDigits[n];
  const parts=[];
  if(n>=10000){parts.push(numberDigits[Math.floor(n/10000)]+"man");n%=10000}
  if(n>=1000){parts.push(numberThousands[Math.floor(n/1000)]);n%=1000}
  if(n>=100){parts.push(numberHundreds[Math.floor(n/100)]);n%=100}
  if(n>=10){parts.push((n>=20?numberDigits[Math.floor(n/10)]:"")+"jū");n%=10}
  if(n)parts.push(numberDigits[n]);
  return parts.join(" ");
}
function numberJapanese(n){
  if(n===0)return "零";
  let out="";
  for(const [place,mark] of [[10000,"万"],[1000,"千"],[100,"百"],[10,"十"]]){
    const digit=Math.floor(n/place);if(digit)out+=(digit===1&&place!==10000?"":numberKanji[digit])+mark;n%=place;
  }
  return out+(n?numberKanji[n]:"");
}
function numberValue(raw){
  if(/^\d{1,5}$/.test(raw))return Number(raw);
  if(raw==="零"||raw==="〇"||raw==="ゼロ")return 0;
  if(!/^[一二三四五六七八九十百千万]+$/.test(raw))return null;
  let value=0,digit=0,last=100000;
  for(const c of raw){
    const unit={十:10,百:100,千:1000,万:10000}[c];
    if(unit){if(unit>=last)return null;value+=(digit||1)*unit;digit=0;last=unit}
    else{if(digit)return null;digit=numberKanji.indexOf(c)}
  }
  const n=value+digit;
  // Only accept valid number spellings, not arbitrary strings of numeral kanji.
  return n<=99999&&(numberJapanese(n)===raw||numberJapanese(n).replace(/^一万/,"万")===raw)?n:null;
}
function numberReference(jp){
  const head=dictionaryHead(jp).normalize("NFKC").trim().replace(/,/g,"");
  const currency=/^¥|円$/.test(head);
  const raw=head.replace(/^¥/,"").replace(/円$/,"");
  if(head==="円"||head==="¥")return {key:"numbers",active:null,currency:true};
  const n=numberValue(raw);
  return n===null?null:{key:"numbers",active:n,currency};
}
const numberGroups=[
  ["Basic numbers · 0–20",Array.from({length:21},(_,i)=>i)],
  ["Tens · 30–90",Array.from({length:7},(_,i)=>(i+3)*10)],
  ["Hundreds · 100–900",Array.from({length:9},(_,i)=>(i+1)*100)],
  ["Thousands · 1,000–9,000",Array.from({length:9},(_,i)=>(i+1)*1000)],
  ["Ten thousands · 10,000–90,000",Array.from({length:9},(_,i)=>(i+1)*10000)]
];
function numberRowReading(n){
  return ({0:"zero / rei",4:"yon / shi",7:"nana / shichi",9:"kyū / ku"})[n]||numberReading(n);
}
function numberGroupIndex(n){
  return n==null?2:n<21?0:n<100?1:n<1000?2:n<10000?3:4;
}
function numberReferencePanel(found){
  const panel=el("div","number-reference-groups");
  const {active,currency}=found;
  panel.append(para("Special readings: 300 sanbyaku · 600 roppyaku · 800 happyaku · 3,000 sanzen · 8,000 hassen.","muted counter-reference-note"));
  panel.append(para("500 = gohyaku (regular)."+(currency?" Add en for yen.":""),"muted counter-reference-note"));
  if(active!==null&&!numberGroups.some(([,ns])=>ns.includes(active))){
    panel.append(add(el("div","number-reference-current"),studyToken(numberJapanese(active)+(currency?"円":""),"time",numberReading(active)+(currency?"-en":"")),el("strong","",active.toLocaleString("en-US")+(currency?" yen":""))));
  }
  for(const [i,[title,ns]] of numberGroups.entries()){
    const group=el("details","number-reference-group");group.open=i===numberGroupIndex(active);
    group.append(el("summary","",title));
    const list=el("ol","counter-reference-list");
    for(const n of ns){
      const reading=numberRowReading(n);
      const item=add(el("li","counter-reference-row"),el("span","counter-reference-number",n.toLocaleString("en-US")),add(el("div","counter-reference-reading"),el("strong","",reading),el("small","muted",numberJapanese(n))),el("span","counter-reference-meaning",currency?numberReading(n)+"-en":specialNumbers.has(n)?"Special":""));
      if(n===active)item.setAttribute("aria-current","true");
      if(specialNumbers.has(n))item.classList.add("counter-special");
      list.append(item);
    }
    group.append(list);panel.append(group);
  }
  return panel;
}
function numberSearchReference(query,hits){
  const trim=String(query||"").trim();
  let found=numberReference(trim);
  if(!found&&/^(numbers?|counting numbers)$/i.test(trim))found={key:"numbers",active:null,currency:false};
  if(!found){
    const q=searchCompact(trim);
    for(const n of numberGroups.flatMap(([,ns])=>ns)){
      const reading=numberReading(n);
      if(q&&[searchCompact(reading),searchCompact(reading+" en")].includes(q)){found={key:"numbers",active:n,currency:q===searchCompact(reading+" en")};break}
    }
  }
  if(!found)return null;
  // Existing lesson vocabulary already has the same reference in its details.
  if(hits.some(({word})=>{const same=numberReference(word.jp);return same&&same.active===found.active&&same.currency===found.currency}))return null;
  const raw=found.active===null?(found.currency?"円":"numbers"):String(found.active)+(found.currency?"円":"");
  const control=numberReferenceControl(found);
  return add(el("article","search-result number-search-result"),add(el("div","number-search-heading"),el("strong","search-romaji",found.active===null?"Numbers":numberReading(found.active)+(found.currency?"-en":"")),el("small","muted",found.active===null?"Number reference":raw+" · Number reference")),control);
}
function numberReferenceControl(found){
  const section=el("section","counter-reference number-reference");
  const panel=el("div","counter-reference-panel");panel.hidden=true;
  const button=btn("",event=>{
    event.stopPropagation();const open=panel.hidden;panel.hidden=!open;button.setAttribute("aria-expanded",String(open));chevron.textContent=open?"▾":"›";
    if(open&&!panel.childElementCount)panel.append(numberReferencePanel(found));
  },"counter-reference-toggle");
  const chevron=el("span","counter-chevron","›");chevron.setAttribute("aria-hidden","true");
  button.append(el("span","","Numbers · 0–90,000"),chevron);button.setAttribute("aria-expanded","false");
  return add(section,button,panel);
}
function counterReference(jp,ro="",word=null){
  const head=dictionaryHead(jp).normalize("NFKC").replace(/才$/,"歳");
  let key,active=null;
  if(head==="何人"&&blankNorm(ro)!=="nanijin")key="people";
  if(["何歳","歳","おいくつ"].includes(head))key="age";
  if(head==="何日")key="dates";
  const match=head.match(/^([0-9一二三四五六七八九十〇]+)(人|日|歳)$/);
  const fullDate=head.match(/^\d+月(\d+)日$/);
  if(match){key={人:"people",日:"dates",歳:"age"}[match[2]];active=counterNumber(match[1]);}
  else if(fullDate){key="dates";active=Number(fullDate[1]);}
  // A day duration (e.g. ichinichi) is not a calendar date.
  if(key==="dates"&&(/duration/i.test(word?.group||"")||/^(?:one|two|three|four|five|six|seven|eight|nine|ten|[0-9]+) days?$/i.test(word?.en||"")||blankNorm(ro)==="ichinichi"))return null;
  return key?{key,active}:numberReference(head);
}
function counterReferenceControl(jp,ro="",word=null){
  const found=counterReference(jp,ro,word);if(!found)return null;
  if(found.key==="numbers")return numberReferenceControl(found);
  const {key,active}=found,ref=counterReferences[key];
  const section=el("section","counter-reference");
  const panel=el("div","counter-reference-panel");panel.hidden=true;
  const button=btn("",event=>{
    event.stopPropagation();
    const open=panel.hidden;panel.hidden=!open;button.setAttribute("aria-expanded",String(open));
    chevron.textContent=open?"▾":"›";
    if(open&&!panel.childElementCount){
      panel.append(para(ref.reading+" · "+ref.question+" · "+ref.meaning,"muted counter-question"));
      const list=el("ol","counter-reference-list");
      ref.readings.forEach((reading,index)=>{
        const n=index+1;
        const japanese=key==="people"?"一二三四五六七八九十"[index]+"人":n+ref.suffix;
        const meaning=key==="people"?n+(n===1?" person":" people"):key==="age"?n+(n===1?" year old":" years old"):"Day "+n;
        const item=add(el("li","counter-reference-row"),el("span","counter-reference-number",String(n)),add(el("div","counter-reference-reading"),el("strong","",reading),el("small","muted",japanese)),el("span","counter-reference-meaning",meaning));
        if(n===active)item.setAttribute("aria-current","true");
        if(ref.special.includes(n))item.classList.add("counter-special");
        list.append(item);
      });
      panel.append(list,para("Highlighted readings have special or shortened forms.","muted counter-reference-note"));
      if(key==="age")panel.append(para("10: jussai or jissai. 20: hatachi.","muted counter-reference-note"));
    }
  },"counter-reference-toggle");
  const chevron=el("span","counter-chevron","›");chevron.setAttribute("aria-hidden","true");
  button.append(el("span","",ref.title),chevron);button.setAttribute("aria-expanded","false");
  return add(section,button,panel);
}
function drawSentenceWordDetail(panel,sentence,jp,type,ro){
  const word=sentenceWordLookup(jp,ro),note=Object.hasOwn(sentenceWordNotes,jp)?sentenceWordNotes[jp]:null;
  const particle=type==="part"?particleGuide.find(t=>t[0]===jp):null;
  panel.append(add(el("div","sentence-word-title"),studyToken(jp,type,ro),el("small","muted",particle?"Particle":word?labels[word.type]||"Word":labels[type]||"Word")));
  const numeric=numberReference(jp);
  panel.append(para(note?.meaning||particle?.[2]||word?.en||(numeric?.active!=null?numeric.active.toLocaleString("en-US")+(numeric.currency?" yen":""):"No separate meaning in the lesson vocabulary."),"sentence-word-meaning"));
  if(note?.note||particle?.[3]||word?.usage)panel.append(para(note?.note||particle?.[3]||word.usage,"muted sentence-word-note"));
  add(panel,counterReferenceControl(jp,ro,word));
  const related=note?.related|| (word?.variantGroup?entries("words",lessons).filter(w=>w.variantGroup===word.variantGroup&&w.jp!==word.jp).map(w=>[w.jp,w.romaji,w.register||w.en]):[]);
  if(related.length){
    const list=el("div","sentence-word-related");list.append(el("small","muted","Related words"));
    for(const [j,r,en] of related)list.append(add(el("div","sentence-word-related-row"),studyToken(j,type,r),el("span","",en)));
    panel.append(list);
  }
  if(word||note?.examples?.length){
    if(word)panel.append(searchDialog?lessonSourceButton(word):el("small","muted","Lesson "+titleId(word.lesson)));
    // Other examples are intentionally read-only, avoiding recursive panels.
    const current=sentenceText(sentence),entriesForWord=word?vocabularyExamples(word):[];
    const extras=(note?.examples||[]).map(([tokens,en])=>{const s=sceneSentence(tokens,en);return {sentence:s,matches:exampleMatches(s.tokens,new Set([jp]))}});
    const examples=[...entriesForWord,...extras].filter(e=>sentenceText(e.sentence)!==current).slice(0,4);
    if(examples.length){
      let index=0;const display=el("div","sentence-word-example"),count=el("small","muted");
      function show(){const e=examples[index];display.replaceChildren(sentenceLine(e.sentence,e.matches,false),englishReveal(e.sentence.en));count.textContent="Example "+(index+1)+" / "+examples.length}
      show();panel.append(add(el("div","sentence-word-example-header"),count,examples.length>1?btn("Next example",()=>{index=(index+1)%examples.length;show()},"next-example"):null),display);
    }
  }
}
function closeSentenceVerbPanels(except=null,root=main){
  for(const button of root.querySelectorAll(".sentence-verb-button[aria-expanded=true],.sentence-word-button[aria-expanded=true]")){
    if(button!==except)button.setAttribute("aria-expanded","false");
  }
  for(const panel of root.querySelectorAll(".sentence-verb-panel:not([hidden])")){
    if(panel._trigger!==except)panel.hidden=true;
  }
}
function sentenceLine(sentence,highlight=null,interactive=true){
  const aligned=sentenceReadings(sentence);
  const line=el("div","cardline sentence-line");
  // Forms are created lazily on tap; this keeps long lessons fast.
  const wrapper=el("div","sentence-with-forms");
  wrapper.append(line);
  let panel=null;
  for(const [i,[jp,type]] of sentence.tokens.entries()){
    const chip=studyToken(jp,type,aligned?.[i],!highlight);
    if(highlight?.has(i))chip.classList.add("example-target");
    const adjectival=type==="adj"||type==="na";
    const forms=interactive&&!sentenceWordNotes[jp]?.fixedExpression?(adjectival?sentenceAdjectiveForms(jp,aligned?.[i],type):sentenceVerbForms(jp,aligned?.[i],type)):[];
    if(!interactive){line.append(chip);continue}
    const trigger=btn("",event=>{
      event.stopPropagation();
      const wasOpen=trigger.getAttribute("aria-expanded")==="true";
      closeSentenceVerbPanels(null,wrapper.closest(".word-search-dialog")||main);
      if(wasOpen)return;
      if(!panel){panel=el("div","sentence-verb-panel");wrapper.append(panel)}
      panel.replaceChildren(el("strong","sentence-verb-heading",forms.length?(adjectival?"Adjective forms":"Verb forms"):"Word details"));
      panel._trigger=trigger;
      if(!forms.length){
        drawSentenceWordDetail(panel,sentence,jp,type,aligned?.[i]);
        panel.hidden=false;
        trigger.setAttribute("aria-expanded","true");
        return;
      }
      const rows=el("div","sentence-form-rows");
      if(adjectival){
        const control=el("div","adjective-register sentence-adjective-register");
        control.setAttribute("role","group");
        control.setAttribute("aria-label","Adjective form style");
        const buttons=["Polite","Casual"].map((label,index)=>btn(label,()=>{
          buttons.forEach((button,i)=>{button.classList.toggle("selected",i===index);button.setAttribute("aria-pressed",String(i===index))});
          drawForms(index===1);
        },index===0?"selected":""));
        buttons.forEach((button,i)=>button.setAttribute("aria-pressed",String(i===0)));
        control.append(...buttons);
        panel.append(control);
      }
      panel.append(rows);
      function drawForms(casual){
        rows.replaceChildren();
        for(const form of forms){
          const actual={...form,jp:casual?form.plainJp:form.jp,ro:casual?form.plain:form.ro,casual};
          const row=add(el("div","sentence-verb-row sentence-form-with-examples"),el("small","",form.label),studyToken(actual.jp,type,actual.ro));
          row.append(...searchFormExampleControl(null,actual,rows,()=>sentenceFormExamples(forms[0],actual,type)));
          rows.append(row);
        }
      }
      drawForms(false);
      panel._trigger=trigger;
      panel.hidden=false;
      trigger.setAttribute("aria-expanded","true");
    },forms.length?"sentence-verb-button"+(adjectival?" sentence-adjective-button":""):"sentence-word-button");
    trigger.setAttribute("aria-expanded","false");
    trigger.setAttribute("aria-label",(forms.length?"Show forms of ":"Show word details for ")+(aligned?.[i]||jp));
    trigger.append(chip);
    line.append(trigger);
  }
  if(highlight){
    line.classList.add("example-token-row");
    line.tabIndex=0;
    line.setAttribute("role","group");
    line.setAttribute("aria-label",prefs.romaji&&aligned?"Rōmaji example sentence":"Japanese example sentence");
    if(prefs.romaji&&aligned){
      const japanese=para(sentenceText(sentence),"example-japanese sentence-text");
      japanese.lang="ja";
      return add(el("div","example-sentence"),wrapper,japanese);
    }
  }
  if(!prefs.romaji||aligned)return wrapper;
  const reading=para(sentence.romaji,highlight?"muted example-romaji sentence-text":"muted full sentence-text");
  reading.lang="ja-Latn";
  if(highlight)return add(el("div","example-sentence"),reading,wrapper);
  line.append(reading);
  return wrapper;
}
const legend=()=>{let d=el("div","legend");for(const t of ["noun","verb","adj","na","time","suru","end","adv","part"])d.append(token(labels[t],t));return d};
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function scopeControl(){let sel=el("select");sel.setAttribute("aria-label","Study scope");const opts=[["all","All lessons"],...lessons.map(l=>[String(l.id),titleId(l.id)+" · "+l.title])];for(const [v,t] of opts){let o=el("option","",t);o.value=v;sel.append(o)}sel.value=String(prefs.scope);sel.onchange=()=>{prefs.scope=sel.value;storePrefs();search="";resetDeck();render()};return sel}
function chooseScope(id){prefs.scope=String(id);storePrefs();search="";resetDeck()}
function nav(to){guidedActive=null;if(to!=="notes"&&to!=="reader")lessonSourceReturn=null;view=to;if(reloadPending&&to!=="practice"&&to!=="reader"&&to!=="blanks"&&to!=="review"&&to!=="interactive"&&!busy){location.reload();return;}search="";if(to==="grammar")grammarTab="lesson";if(to==="practice")resetDeck();if(to==="blanks")resetBlanks();if(to!=="reader"&&pdfURL){URL.revokeObjectURL(pdfURL);pdfURL=""}render();main.scrollTop=0}
let readerBackView="lessons";
function openReader(id){readerBackView=view==="notes"?"notes":view==="lesson"?"lesson":"lessons";readerId=id;pageIndex=0;view="reader";render();main.scrollTop=0}
function openDB(){return new Promise((resolve,reject)=>{let r=indexedDB.open("nihongo-benkyo-local-v1",1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains("lessons"))r.result.createObjectStore("lessons",{keyPath:"id"})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function readDB(){return new Promise((resolve,reject)=>{let r=db.transaction("lessons").objectStore("lessons").getAll();r.onsuccess=()=>resolve(r.result.sort((a,b)=>a.id-b.id));r.onerror=()=>reject(r.error)})}
// Apply glossary corrections to both cached and newly imported lesson records.
const casualFamilyGlosses={
  "母ちゃん":["Mom (very casual)","kāchan","かあちゃん"],
  "父ちゃん":["Dad (very casual)","tōchan","とうちゃん"],
  "じいちゃん":["Grandpa (very casual)","jīchan","じいちゃん"],
  "ばあちゃん":["Grandma (very casual)","bāchan","ばあちゃん"],
  "兄ちゃん":["Big brother (very casual)","nīchan","にいちゃん"],
  "姉ちゃん":["Big sister (very casual)","nēchan","ねえちゃん"]
};
function correctLessonGlossary(lesson){
  if(!Array.isArray(lesson?.words))return lesson;
  return {...lesson,words:lesson.words.map(w=>{
    const correction=casualFamilyGlosses[w?.jp];
    return correction&&w.romaji===correction[1]
      ?{...w,en:correction[0],kana:correction[2],register:"Very casual",usage:"Familiar family address; avoid in formal situations."}:w;
  })};
}
function resolveLessonPack(pack){
  if(pack.format!=="nihongo-benkyo-pack-v1"||!Array.isArray(pack.lessons)||!pack.lessons.length){
    throw Error("This is not a valid Nihongo Benkyo lesson pack.");
  }
  const vocabulary=Array.isArray(pack.vocabulary)?new Map(pack.vocabulary.map(word=>[word.id,word])):null;
  const resolved=pack.lessons.map(lesson=>vocabulary&&Array.isArray(lesson?.wordRefs)
    ?{...lesson,words:lesson.wordRefs.map(id=>vocabulary.get(id))}
    :lesson);
  if(!resolved.every(validLesson))throw Error("This is not a valid Nihongo Benkyo lesson pack.");
  return resolved.map(correctLessonGlossary);
}
function writeDB(list){return new Promise((resolve,reject)=>{let tx=db.transaction("lessons","readwrite");let s=tx.objectStore("lessons");for(const l of list)s.put(l);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
function validLesson(l){return l&&Number.isInteger(l.id)&&l.id>0&&typeof l.title==="string"&&Array.isArray(l.words)&&Array.isArray(l.sentences)&&l.words.every(w=>w&&typeof w.jp==="string"&&typeof w.en==="string"&&typeof w.romaji==="string")&&l.sentences.every(s=>s&&typeof s.en==="string"&&typeof s.romaji==="string"&&Array.isArray(s.tokens)&&s.tokens.length&&s.tokens.every(t=>Array.isArray(t)&&typeof t[0]==="string"&&typeof t[1]==="string"))&&(!l.pdf||typeof l.pdf==="string")&&(!l.pdfPath||l.pdfPath===builtInPdfPath(l))&&(!l.pages||Array.isArray(l.pages)&&l.pages.every(p=>typeof p==="string"))}
async function importPack(f){if(!f)return;busy=true;notice="Importing study pack…";render();try{let imported=resolveLessonPack(JSON.parse(await f.text()));if(!db)throw Error("Local storage is unavailable. Please open the app in a normal browser.");await writeDB(imported);lessons=(await readDB()).map(correctLessonGlossary);prefs.scope="all";storePrefs();resetDeck();notice="Imported "+imported.length+" lessons. Your study progress is preserved.";view="lessons";if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{})}catch(e){notice="Import failed: "+e.message}finally{busy=false;fileInput.value="";render()}}
fileInput.onchange=()=>importPack(fileInput.files[0]);
pdfInput.onchange=async()=>{let f=pdfInput.files[0],l=findLesson(pdfTarget);if(!f||!l)return;try{if(!db)throw Error("Local storage unavailable");if(f.type!=="application/pdf"&&!f.name.toLowerCase().endsWith(".pdf"))throw Error("Select a PDF file");let data=new Uint8Array(await f.arrayBuffer()),str="";for(let i=0;i<data.length;i+=8192)str+=String.fromCharCode(...data.subarray(i,i+8192));let updated={...l,pdf:btoa(str),pages:[]};await writeDB([updated]);lessons=(await readDB()).map(correctLessonGlossary);notice="PDF updated for lesson "+titleId(l.id);pageIndex=0;render()}catch(e){notice=e.message;render()}finally{pdfInput.value=""}};
function builtInPdfPath(l){return "./PDF/Japanese_Lesson_"+titleId(l.id)+"_Color_Cards.pdf"}
function pdfLink(l){if(l.pdfPath===builtInPdfPath(l)&&!l.pdf)return l.pdfPath;if(pdfURL)URL.revokeObjectURL(pdfURL);const data=atob(l.pdf),bytes=Uint8Array.from(data,c=>c.charCodeAt(0));pdfURL=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));return pdfURL}
function home(){header("Study Japanese","Your lessons, your pace.");let p=progress(lessons);main.append(card(row(el("strong","","Vocabulary progress"),el("strong","",p.learned+" / "+p.words)),bar(p.learned,p.words),row(el("small","",p.slearned+" / "+p.sentences+" sentences learned"),el("small","",lessons.length+" lessons"))));let grid=el("div","grid");for(const [t,desc,v] of [["Vocabulary","Japanese · rōmaji · English","words"],["Sentences","Classroom color cards","sentences"],["Flashcards","Recall in both directions","practice"],["Quiz","Test your understanding","quiz"]]){let b=btn("",()=>{if(v==="quiz"){prefs.mode="quiz";storePrefs();nav("practice")}else{if(v==="practice"){prefs.mode="flash";storePrefs()}nav(v)}},"tile");b.append(el("strong","",t),el("small","",desc));grid.append(b)}main.append(grid,el("h2","","Lesson library"));if(!lessons.length){main.append(card(el("h3","","Import your lesson pack"),para("Choose the Nihongo Benkyo JSON pack. It contains the original lesson PDFs, vocabulary and sentence cards. The pack stays on this device.","muted"),btn("Import lessons",()=>fileInput.click(),"primary full")));return}
for(const l of lessons){let p=progress([l]),box=el("section","card"),top=el("div","lesson");let num=el("div","num",titleId(l.id)),info=add(el("div","grow"),el("h3","",l.title),el("small","",(l.date||"")+" · "+p.words+" words · "+p.sentences+" sentences"));top.append(num,info);box.append(top,bar(p.learned,p.words),actions(btn((l.pdf||l.pdfPath)?"Read PDF":"PDF unavailable",()=>openReader(l.id)),btn("Study",()=>{chooseScope(l.id);nav("words")},"primary")));main.append(box)}main.append(btn("Add / update lesson pack",()=>fileInput.click(),"full"))}
function reader(){let l=findLesson(readerId);if(!l){nav("lessons");return}header("Lesson "+titleId(l.id),l.title);main.append(row(btn("← Back",()=>nav(readerBackView)),btn("Study this lesson",()=>{chooseScope(l.id);nav("words")},"primary")));if(!l.pdf&&!l.pdfPath){main.append(card(para("No original PDF attached."),btn("Import PDF",()=>{pdfTarget=l.id;pdfInput.click()})));return}let url=pdfLink(l),open=el("a","button primary","Open original PDF");open.href=url;open.target="_blank";open.rel="noopener";let dl=el("a","button","Save PDF");dl.href=url;dl.download="Japanese_Lesson_"+titleId(l.id)+"_Color_Cards.pdf";main.append(actions(open,dl));if(!l.pages?.length){main.append(card(para("Open the PDF above to read all pages in your device's PDF viewer.","muted")));return}let toolbar=el("div","reader-toolbar");const update=()=>{let p=l.pages[pageIndex];img.src="data:image/jpeg;base64,"+p;img.alt="Lesson "+titleId(l.id)+", page "+(pageIndex+1);pageLabel.textContent="Page "+(pageIndex+1)+" / "+l.pages.length;prev.disabled=pageIndex===0;next.disabled=pageIndex===l.pages.length-1;pageSelect.value=String(pageIndex)};let prev=btn("‹",()=>{pageIndex--;update()}),next=btn("›",()=>{pageIndex++;update()}),pageLabel=el("small"),pageSelect=el("select");pageSelect.setAttribute("aria-label","Jump to PDF page");for(let i=0;i<l.pages.length;i++){let o=el("option","",String(i+1));o.value=String(i);pageSelect.append(o)}pageSelect.onchange=()=>{pageIndex=Number(pageSelect.value);update()};toolbar.append(prev,pageLabel,pageSelect,next);let img=el("img");let panel=add(el("div","reader"),toolbar,img);main.append(panel,para("Swipe or use the arrows to change page. Open the original PDF for full-resolution zoom and printing.","muted"));let sx=0,sy=0;img.addEventListener("touchstart",e=>{if(e.touches.length===1){sx=e.touches[0].clientX;sy=e.touches[0].clientY}},{passive:true});img.addEventListener("touchend",e=>{if(e.changedTouches.length===1){let dx=e.changedTouches[0].clientX-sx,dy=e.changedTouches[0].clientY-sy;if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.5){pageIndex=Math.max(0,Math.min(l.pages.length-1,pageIndex+(dx<0?1:-1)));update()}}},{passive:true});update()}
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
    })));
  }
  return controls;
}
function normalize(s){return String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()}

const activeVocabularyModes=new Map();
function vocabularyModeKey(scope){
  return scope==="all"?"nb.vocabularyMode":"nb.vocabularyMode."+scope;
}
function vocabularyModeScope(){
  return findLesson(prefs.scope)?String(prefs.scope):"all";
}
function vocabularyMode(){
  const scope=vocabularyModeScope();
  const defaultMode=scope==="all"?"type":"topic";
  const mode=activeVocabularyModes.get(scope)??load(vocabularyModeKey(scope),defaultMode);
  return ["type","topic","list"].includes(mode)?mode:defaultMode;
}
function mergeVocabularyVariants(items){
  const groups=new Map(),out=[];
  for(const word of items){
    if(word.variantMembers){out.push(word);continue}
    if(!word.variantGroup){out.push(word);continue}
    if(!groups.has(word.variantGroup)){const members=[];groups.set(word.variantGroup,members);out.push(members)}
    groups.get(word.variantGroup).push(word);
  }
  return out.map(item=>{
    if(!Array.isArray(item))return item;
    item.sort((a,b)=>(a.variantOrder??99)-(b.variantOrder??99));
    if(item.length===1)return item[0];
    return {...item[0],en:item[0].variantLabel||item[0].en,variantMembers:item};
  });
}
function variantMembers(word){return word.variantMembers||[word]}
function groupIsLearned(word){return variantMembers(word).every(member=>Boolean(known[key(member)]))}
function closeOtherVocabularyCards(active){
  for(const card of main.querySelectorAll(".vocabulary-word[open]")){
    if(card!==active)card.open=false;
  }
}
function registerVariantRows(word,onChange){
  const wrap=el("div","variant-rows");
  const updates=[];
  for(const member of variantMembers(word)){
    const check=btn("",event=>{
      event.stopPropagation();
      mark(member,!known[key(member)]);
      refresh();onChange();
    },"variant-learn");
    function refresh(){const active=Boolean(known[key(member)]);check.textContent=active?"✓":"○";check.setAttribute("aria-pressed",String(active));check.classList.toggle("selected",active)}
    refresh();updates.push(refresh);
    check.setAttribute("aria-label","Mark "+member.romaji+" learned");
    const block=add(el("div","variant-row"),
      add(el("div","variant-row-heading"),el("strong","",member.register||"Related word"),check),
      wordCard(member),para(member.usage||member.en,"variant-usage"));
    const examples=vocabularyExampleButton(member);
    if(examples)block.append(examples);
    const forms=vocabularyForms(member);
    if(forms)block.append(forms);
    wrap.append(block);
  }
  return {wrap,refresh:()=>updates.forEach(update=>update())};
}
// A focused vocabulary card uses the existing card DOM (including learned
// state and examples) rather than making a second copy of it.
let vocabularyFocus=null;
function resetVocabularyFocus(){
  vocabularyFocus=null;
  main.classList.remove("vocabulary-focused");
  main.style.removeProperty("--vocabulary-scroll-room");
}
function openVocabularyFocus(cell,previousScroll){
  if(!cell.open||!cell.isConnected||!cell.closest("#list"))return;
  if(vocabularyFocus?.cell===cell)return;
  if(vocabularyFocus)closeVocabularyFocus();
  const list=cell.closest("#list");
  const placeholder=document.createComment("vocabulary card position");
  cell.before(placeholder);
  const panel=el("section","vocabulary-focus-panel");
  panel.setAttribute("aria-label","Vocabulary card");
  vocabularyFocus={cell,placeholder,panel,list,scroll:previousScroll??main.scrollTop,room:main.style.getPropertyValue("--vocabulary-scroll-room")};
  panel.append(cell);
  main.append(panel);
  main.style.removeProperty("--vocabulary-scroll-room");
  main.classList.add("vocabulary-focused");
  main.scrollTop=0;
  requestAnimationFrame(()=>{if(vocabularyFocus?.cell===cell)main.scrollTop=0});
}
function restoreVocabularyFocus(cell){
  const state=vocabularyFocus;
  if(!state||state.cell!==cell)return;
  vocabularyFocus=null;
  if(state.placeholder.isConnected)state.placeholder.replaceWith(cell);
  state.panel.remove();
  main.classList.remove("vocabulary-focused");
  if(state.room)main.style.setProperty("--vocabulary-scroll-room",state.room);
  main.scrollTop=state.scroll;
  requestAnimationFrame(()=>{
    if(!vocabularyFocus&&state.list.isConnected)main.scrollTop=state.scroll;
  });
}
function closeVocabularyFocus(){
  if(!vocabularyFocus)return false;
  const cell=vocabularyFocus.cell;
  cell.open=false;
  closeInlineExamples(cell);
  restoreVocabularyFocus(cell);
  return true;
}
function scrollVocabularySection(section){
  if(!section.open||!section.isConnected||vocabularyFocus)return;
  const back=main.querySelector(".study-material-back-bar");
  if(!back)return;
  main.style.removeProperty("--vocabulary-scroll-room");
  const offset=main.scrollTop+section.getBoundingClientRect().top-back.getBoundingClientRect().bottom-6;
  const top=Math.max(0,offset);
  const extra=Math.ceil(top+main.clientHeight-main.scrollHeight);
  if(extra>0)main.style.setProperty("--vocabulary-scroll-room",extra+"px");
  main.scrollTop=top;
}
function compactWordCard(x,{showLesson=false,showVerbClass=false}={}){
  const cell=el("details","related-word vocabulary-word");
  cell._sourceWordIds=variantMembers(x).map(w=>w.id||w.jp);
  const content=el("summary","vocabulary-summary");
  cell.setAttribute("name","vocabulary-cards");
  cell.append(content);
  const headword=add(el("span","vocabulary-headword"),wordCard(x));
  content.append(headword,el("span","related-meaning",x.en));
  if(x.variantMembers)content.append(el("small","variant-count",x.variantMembers.length+" forms"));
  else if(x.register)content.append(el("small","variant-count",x.register));
  if(showVerbClass&&isVerb(x)){
    const label=verbClass(x);
    if(label)content.append(el("small","verb-class-tag",label));
  }
  if(showLesson)content.append(el("small","related-meta","Lesson "+titleId(x.lesson)));
  const learned=groupIsLearned(x);
  let variantPanel=null;
  const learn=btn(learned?"✓":"○",event=>{
    event.preventDefault();
    event.stopPropagation();
    const next=!groupIsLearned(x);
    for(const member of variantMembers(x))mark(member,next);
    updateLearn();variantPanel?.refresh();
  },learned?"vocabulary-learn selected":"vocabulary-learn");
  function updateLearn(){
    const active=groupIsLearned(x);
    learn.textContent=active?"✓":"○";
    learn.classList.toggle("selected",active);
    learn.setAttribute("aria-pressed",String(active));
  }
  learn.setAttribute("aria-label","Mark "+x.romaji+" learned");
  learn.setAttribute("aria-pressed",String(learned));
  content.append(learn);
  let expanded=false;
  let examples=null;
  let previousScroll;
  content.addEventListener("click",()=>{
    if(!cell.open){previousScroll=main.scrollTop;closeOtherVocabularyCards(cell)}
  });
  cell.addEventListener("toggle",()=>{
    if(!cell.open){
      closeInlineExamples(cell);
      restoreVocabularyFocus(cell);
      return;
    }
    closeOtherVocabularyCards(cell);
    if(!expanded){
      expanded=true;
      if(x.variantMembers){
        variantPanel=registerVariantRows(x,updateLearn);
        cell.append(variantPanel.wrap);
      }else{
      if(x.usage)cell.append(para(x.usage,"variant-usage singular-usage"));
      examples=vocabularyExampleButton(x);
      const forms=vocabularyForms(x);
      const test=forms?formTestToggle(cell,forms,isVerb(x)?"verb forms":"adjective forms"):null;
      if(test||examples)cell.append(add(el("div","vocabulary-card-actions"),test,examples));
      add(cell,counterReferenceControl(x.jp,x.romaji,x),timeWordVisuals(x),forms);
      }
    }
    if(x.type==="noun"&&examples?.getAttribute("aria-expanded")==="false"){
      examples.click();
    }
    openVocabularyFocus(cell,previousScroll);
    previousScroll=undefined;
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
  heading.addEventListener("click",()=>{
    if(!section.open)requestAnimationFrame(()=>scrollVocabularySection(section));
  });
  return section;
}
function lessonWordTopic(word){
  const group=String(word.group||"").toLowerCase();
  if(group==="formal language"||/^(言います|申します)$/.test(word.polite||""))return "Greetings & introductions";
  if(isVerb(word))return "Verbs";
  if(/^(lesson review|review)$/.test(group))return "Review vocabulary";
  if(/greetings|introductions|^conversation$|^expressions$|grammar and communication/.test(group))return "Greetings & introductions";
  if(/language|^countries$|^people\b.*classroom/.test(group))return "People, countries & languages";
  if(group==="family and weather")return vocabularyTopic(word)[0]==="Weather"?"Weather & seasons":"People & family";
  if(group==="sports and other interests")return "Sports & interests";
  if(group==="events"||group==="birthdays")return "Birthdays & events";
  if(/seasons|temperature|weather/.test(group))return "Weather & seasons";
  if(/^(foods?|more food|meals|drinks|fruit|fruit from|food and|new items and foods)\b/.test(group))return "Food & drinks";
  if(/^(destinations|related destinations|places|things and places)\b/.test(group))return "Places & travel";
  if(/clothing|^everyday (objects|vocabulary)$|shopping|^objects$|^things to buy/.test(group))return "Everyday things";
  if(/^family|^people|^animals$/.test(group))return group==="animals"?"Animals":"People & family";
  if(/adjective/.test(group))return "Adjectives";
  if(/degree|preferences|^descriptions$/.test(group))return "Descriptions & preferences";
  if(/numbers?|number practice|^age$/.test(group))return "Numbers & age";
  if(word.type==="time"||/days|routine|months|calendar|birthdays|time expressions|^time of day$/.test(group)){
    const timeTopic=calendarSubtopic(dictionaryHead(word.jp),group);
    return ["Days of the month","Months","Days of the week"].includes(timeTopic)?timeTopic:"Time & dates";
  }
  return vocabularyTopic(word)[0];
}
function lessonTopicBuckets(words){
  const topics=new Map();
  for(const word of words){
    const title=lessonWordTopic(word);
    if(!topics.has(title))topics.set(title,[]);
    topics.get(title).push(word);
  }
  return topics;
}
function lessonVocabularySections(items,reviewIds,open,showLesson){
  const sections=el("div","vocabulary-groups");
  function appendGroups(container,topics,minSize,nested=false){
    const small=[];
    const groups=[];
    for(const [title,words] of topics){
      if(title==="Other words"||words.length<minSize){
        small.push(...words);
        continue;
      }
      groups.push([title,[...words]]);
    }
    // Always keep vocabulary inside expandable groups. Combine small leftover
    // topics with an existing review group instead of leaving stray cards.
    const reviewGroup=!nested&&groups.find(([title])=>title==="Review vocabulary");
    const combined=Boolean(reviewGroup&&small.length);
    if(combined)reviewGroup[1].push(...small.splice(0));
    for(const [title,words] of groups){
      const isReview=title==="Review vocabulary";
      const label=isReview&&combined?"Review & extra vocabulary":title;
      const section=vocabularySection(label,words.length,open);
      if(nested)section.classList.add("vocabulary-subgroup");
      if(!nested&&isReview&&words.length>=24){
        const subtopics=lessonTopicBuckets(words);
        const substantial=[...subtopics].filter(([name,group])=>name!=="Review vocabulary"&&name!=="Other words"&&group.length>=6);
        if(substantial.length>=2){
          const groupedWords=new Set(substantial.flatMap(([,group])=>group));
          appendGroups(section,new Map([...substantial,["Other words",words.filter(word=>!groupedWords.has(word))]]),6,true);
        }else section.append(vocabularyWordGrid(words,{showLesson:false,showVerbClass:true}));
      }else section.append(vocabularyWordGrid(words,{showLesson:showLesson&&!nested&&!isReview,showVerbClass:true}));
      container.append(section);
    }
    if(small.length){
      const other=vocabularySection(groups.length?"Other vocabulary":"Vocabulary",small.length,open);
      if(nested)other.classList.add("vocabulary-subgroup");
      other.append(vocabularyWordGrid(small,{showLesson:showLesson&&!nested,showVerbClass:true}));
      container.append(other);
    }
  }
  const topics=lessonTopicBuckets(items.filter(word=>!reviewIds.has(word.id)));
  const review=topics.get("Review vocabulary")||[];
  topics.delete("Review vocabulary");
  review.push(...items.filter(word=>reviewIds.has(word.id)));
  if(review.length)topics.set("Review vocabulary",review);
  const verbs=topics.get("Verbs");
  if(verbs){
    topics.delete("Verbs");
    appendGroups(sections,new Map([["Verbs",verbs],...topics]),4);
  }else appendGroups(sections,topics,4);
  return sections;
}
// Explicit adjective opposites: only pair words that are present in this grid.
const adjectiveOpposites=new Map([
  ["大きい","小さい"],["高い","安い"],["おいしい","まずい"],["易しい","難しい"],
  ["暑い","寒い"],["長い","短い"],["面白い","つまらない"],["新しい","古い"],
  ["いい","悪い"],["好き","嫌い"],["大好き","大嫌い"],["静か","にぎやか"],["暖かい","涼しい"]
].flatMap(([a,b])=>[[a,b],[b,a]]));
function vocabularyWordGrid(words,options,listMode=false){
  const grid=el("div",listMode?"vocabulary-grid vocabulary-list":"vocabulary-grid");
  const pending=new Set(words);
  const adjectiveHead=word=>["adj","na"].includes(word.type)?dictionaryHead(word.jp):"";
  for(const word of words){
    if(!pending.delete(word))continue;
    const head=adjectiveHead(word);
    const opposite=adjectiveOpposites.get(head);
    const partner=opposite&&words.find(candidate=>pending.has(candidate)&&candidate.type===word.type&&adjectiveHead(candidate)===opposite);
    const card=compactWordCard(word,options);
    if(!partner){grid.append(card);continue}
    pending.delete(partner);
    const pair=el("div","vocabulary-opposite-pair");
    pair.setAttribute("role","group");
    pair.setAttribute("aria-label","Opposite adjectives");
    const link=btn("↔",()=>{
      const highlighted=pair.classList.toggle("opposites-highlighted");
      link.setAttribute("aria-pressed",String(highlighted));
      link.setAttribute("aria-label",highlighted?"Hide opposite pair outline":"Highlight opposite pair");
    },"vocabulary-opposite-link");
    link.setAttribute("aria-label","Highlight opposite pair");
    link.setAttribute("aria-pressed","false");
    link.title="Highlight these opposites";
    pair.append(card,link,compactWordCard(partner,options));
    grid.append(pair);
  }
  return grid;
}
function vocabularyGroups(list,items,showMatches,byTopic=false,scope=prefs.scope){
  items=mergeVocabularyVariants(items);
  const singleLesson=scope!=="all";
  const reviewIds=new Set(singleLesson?findLesson(scope)?.reviewWordRefs:[]);
  const showLesson=new Set(items.map(word=>word.lesson)).size>1;
  if(singleLesson&&byTopic){
    list.append(lessonVocabularySections(items,reviewIds,showMatches,showLesson));
    return;
  }
  let grouping=byTopic?vocabularyTopics:vocabularyTypes;
  if(singleLesson)grouping=[["Verbs"],...grouping.filter(([title])=>title!=="Verbs")];
  const classify=byTopic?vocabularyTopic:vocabularyType;
  const groups=new Map();
  const reviewWords=[];
  for(const word of items){
    if(reviewIds.has(word.id)){
      reviewWords.push(word);
      continue;
    }
    const [type,subtype=type]=singleLesson&&isVerb(word)?["Verbs"]:classify(word);
    if(!groups.has(type))groups.set(type,new Map());
    const subgroups=groups.get(type);
    if(!subgroups.has(subtype))subgroups.set(subtype,[]);
    subgroups.get(subtype).push(word);
  }
  const sections=el("div","vocabulary-groups");
  for(const [title,order] of grouping){
    const subgroups=groups.get(title);
    if(!subgroups)continue;
    const count=[...subgroups.values()].reduce((total,words)=>total+words.length,0);
    const section=vocabularySection(title,count,showMatches);
    for(const subtype of order||[title]){
      const words=subgroups.get(subtype);
      if(!words)continue;
      const grid=vocabularyWordGrid(words,{showLesson,showVerbClass:singleLesson});
      if(order){
        const nested=vocabularySection(subtype,words.length,showMatches);
        nested.classList.add("vocabulary-subgroup");
        nested.append(grid);
        section.append(nested);
      }else section.append(grid);
    }
    sections.append(section);
  }
  if(reviewWords.length){
    const review=vocabularySection("Review vocabulary",reviewWords.length,showMatches);
    const grid=vocabularyWordGrid(reviewWords,{showLesson:false,showVerbClass:true});
    sections.append(add(review,grid));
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
    if(!polite.endsWith("ます")||!ro.endsWith("masu")||ro.includes("/"))return [];
    const forms=politeVerbForms(polite,ro);
    // A first-person suggestion is not a natural use of these honorific verbs.
    return ["いらっしゃいます","おっしゃいます"].includes(polite)?forms.filter(f=>f.label!=="Suggestion"):forms;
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
      const answer=studyToken(form.jp,word.type,form.ro);
      answer.classList.add("form-test-answer");
      const label=form.label.toLowerCase()+" form";
      const reveal=btn("",()=>{
        const revealed=item.toggleAttribute("data-test-revealed");
        reveal.setAttribute("aria-expanded",String(revealed));
        reveal.setAttribute("aria-label",(revealed?"Hide ":"Reveal ")+label);
        if(!revealed)closeInlineExamples(item);
      },"form-test-reveal");
      reveal.dataset.revealLabel="Reveal "+label;
      reveal.setAttribute("aria-label",reveal.dataset.revealLabel);
      reveal.setAttribute("aria-expanded","false");
      const placeholder=token("",word.type);
      placeholder.classList.add("form-test-placeholder");
      placeholder.setAttribute("aria-hidden","true");
      reveal.append(placeholder,studyToken(form.jp,word.type,form.ro));
      heading.append(el("small","",form.label),answer,reveal);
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
  if(jp==="こちら"){
    return {tokens:[target,["へ","part","e"],["どうぞ","phrase","dōzo"]],en:"This way, please."};
  }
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
      [["昨日","time","kinō","Yesterday"],["先週","time","senshū","Last week"],["先月","time","sengetsu","Last month"],["今朝","time","kesa","This morning"]]:
      [["明日","time","ashita","Tomorrow"],["来週","time","raishū","Next week"],["今日","time","kyō","Today"],["今度","time","kondo","Next time"]];
    for(const [jp,type,ro,en] of time){
      examples.push({tokens:[[jp,type,ro],...example.tokens],en:en+", "+example.en.replace(/^Let's /,"let's ")});
    }
  }
  return examples;
}

function extraVerbFormExamples(word,form){
  const polite=dictionaryHead(word.polite),label=form.label;
  const past=label.startsWith("Past"),neg=label.includes("negative")||label==="Negative",suggest=label==="Suggestion";
  const table={
    "いらっしゃいます":[["先生~sensei|は|学校~gakkō|に","The teacher","is at school","was at school","be at school"],["田中さん~Tanaka-san|は|事務所~jimusho|に","Mr. Tanaka","is at the office","was at the office","be at the office"],["社長~shachō|は|会議室~kaigishitsu|に","The president","is in the meeting room","was in the meeting room","be in the meeting room"],["お母さん~okāsan|は|家~ie|に","Your mother","is at home","was at home","be at home"],["先生~sensei|は|図書館~toshokan|に","The teacher","is in the library","was in the library","be in the library"]],
    "おっしゃいます":[["先生~sensei|は|ありがとう~arigatō~phrase|と","The teacher","says thank you","said thank you","say thank you"],["社長~shachō|は|大丈夫~daijōbu~na|だ~da~end|と","The president","says it is okay","said it was okay","say it is okay"],["先生~sensei|は|明日~ashita~time|と","The teacher","says tomorrow","said tomorrow","say tomorrow"],["田中さん~Tanaka-san|は|行く~iku~verb|と","Mr. Tanaka","says he will go","said he would go","say he will go"],["先生~sensei|は|休み~yasumi|だ~da~end|と","The teacher","says it is a day off","said it was a day off","say it is a day off"]],
    "いたします":[["ご案内~go-annai|を","I","show you the way","showed you the way","show you the way"],["ご連絡~gorenraku|を","I","contact you","contacted you","contact you"],["確認~kakunin|を","I","check","checked","check"],["ご説明~gosetsumei|を","I","explain","explained","explain"],["お電話~odenwa|を","I","call you","called you","call you"]],
    "います":[["家~ie|に|猫~neko|が","A cat","is at home","was at home","be at home"],["教室~kyōshitsu|に|先生~sensei|が","The teacher","is in the classroom","was in the classroom","be in the classroom"],["公園~kōen|に|子供~kodomo|が","A child","is in the park","was in the park","be in the park"],["駅~eki|に|友達~tomodachi|が","My friend","is at the station","was at the station","be at the station"],["家~ie|に|犬~inu|が","A dog","is at home","was at home","be at home"]]
  };
  const particle={"は":"wa","が":"ga","を":"o","に":"ni","へ":"e","と":"to"};
  const make=(p,en)=>({tokens:[...p.split("|").map(x=>{let [j,r,type]=x.split("~");return [j,type||(r?"noun":"part"),r||particle[j]||j]}),[form.jp,word.type,form.ro]],en});
  if(suggest){
    const contexts={"申します":[["私~watashi|から","Let me speak first."],["私~watashi|が|先に~saki ni~adv","Let me say it first."],["私~watashi|から|お礼~orei|を","Let me express my thanks."],["私~watashi|が|名前~namae|を","Let me give my name."],["私~watashi|から|一言~hitokoto","Let me say a few words."]],
      "参ります":[["私~watashi|が|先に~saki ni~adv","Let me go first."],["明日~ashita~time|私~watashi|が","Let me come tomorrow."],["すぐ~sugu~adv|私~watashi|が","Let me come right away."],["午後~gogo~time|に|私~watashi|が","Let me come this afternoon."],["私~watashi|が|そちら~sochira|へ","Let me go over there."]],
      "いたします":[["私~watashi|が|ご案内~go-annai|を","Let me show you the way."],["私~watashi|が|確認~kakunin|を","Let me check."],["私~watashi|が|ご説明~gosetsumei|を","Let me explain."],["私~watashi|が|お電話~odenwa|を","Let me call you."],["私~watashi|が|予約~yoyaku|を","Let me make the reservation."]],
      "います":[["ここ~koko|に","Let's stay here."],["家~ie|に","Let's stay home."],["駅~eki|に","Let's stay at the station."],["教室~kyōshitsu|に","Let's stay in the classroom."],["もう少し~mō sukoshi~adv|ここ~koko|に","Let's stay here a little longer."]]};
    return (contexts[polite]||[]).map(([p,en])=>make(p,en));
  }
  return (table[polite]||[]).filter(([p])=>!past||!p.startsWith("明日")).map(([p,subject,present,pastText,base])=>{
    let pred=past?pastText:present;
    if(neg)pred=pred.startsWith("is ")?"is not "+pred.slice(3):pred.startsWith("was ")?"was not "+pred.slice(4):(past?"did not ":(subject==="I"?"do not ":"does not "))+base.replace(" tomorrow","");
    else if(!past&&subject==="I")pred="will "+base;
    return make(p,subject+" "+pred+".");
  });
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
// Use contextual sentences, not isolated vocabulary or bare "X desu" drills.
function contextualExample(sentence,matches){
  return Array.isArray(sentence.tokens)&&sentence.tokens.length>1&&matches.size>0&&
    sentence.tokens.some(([jp,type],index)=>!matches.has(index)&&
      !["part","end","punct"].includes(type)&&/[\p{L}\p{N}]/u.test(jp));
}
const adjectiveSentenceContexts={
  "大きい":["big",[["この家","kono ie","This house"],["あの犬","ano inu","That dog"],["この部屋","kono heya","This room"],["その車","sono kuruma","That car"],["このかばん","kono kaban","This bag"]]],
  "小さい":["small",[["このかばん","kono kaban","This bag"],["私の部屋","watashi no heya","My room"],["あの犬","ano inu","That dog"],["この机","kono tsukue","This desk"],["この店","kono mise","This shop"]]],
  "高い":["expensive",[["この時計","kono tokei","This watch"],["その車","sono kuruma","That car"],["この靴","kono kutsu","This pair of shoes"],["あのビル","ano biru","That building","tall"],["この山","kono yama","This mountain","high"]]],
  "安い":["inexpensive",[["この本","kono hon","This book"],["そのシャツ","sono shatsu","That shirt"],["この切符","kono kippu","This ticket"],["あのホテル","ano hoteru","That hotel"],["この傘","kono kasa","This umbrella"]]],
  "おいしい":["delicious",[["このラーメン","kono rāmen","This ramen"],["このカレー","kono karē","This curry"],["晩ご飯","bangohan","Dinner"],["そのケーキ","sono kēki","That cake"],["このコーヒー","kono kōhī","This coffee"]]],
  "まずい":["bad-tasting",[["この料理","kono ryōri","This dish"],["このスープ","kono sūpu","This soup"],["そのコーヒー","sono kōhī","That coffee"],["今日の昼ご飯","kyō no hirugohan","Today's lunch"],["このジュース","kono jūsu","This juice"]]],
  "易しい":["easy",[["この問題","kono mondai","This question"],["この質問","kono shitsumon","This question"],["この練習","kono renshū","This exercise"],["その質問","sono shitsumon","That question"],["日本語","nihongo","Japanese"]]],
  "難しい":["difficult",[["日本語","nihongo","Japanese"],["英語","eigo","English"],["この質問","kono shitsumon","This question"],["その質問","sono shitsumon","That question"],["この本","kono hon","This book"]]],
  "暑い":["hot",[["東京","tōkyō","Tokyo"],["この部屋","kono heya","This room"],["沖縄","okinawa","Okinawa"],["大阪","ōsaka","Osaka"],["外","soto","It outside"]]],
  "寒い":["cold",[["北海道","hokkaidō","Hokkaido"],["この部屋","kono heya","This room"],["外","soto","It outside"],["長野","nagano","Nagano"],["この教室","kono kyōshitsu","This classroom"]]],
  "長い":["long",[["この映画","kono eiga","This movie"],["この道","kono michi","This road"],["そのスカート","sono sukāto","That skirt"],["その映画","sono eiga","That movie"],["この橋","kono hashi","This bridge"]]],
  "短い":["short",[["このスカート","kono sukāto","This skirt"],["この映画","kono eiga","This movie"],["今日の授業","kyō no jugyō","Today's lesson"],["この鉛筆","kono enpitsu","This pencil"],["この道","kono michi","This road"]]],
  "面白い":["interesting",[["この漫画","kono manga","This manga"],["その本","sono hon","That book"],["今日の授業","kyō no jugyō","Today's lesson"],["この映画","kono eiga","This movie"],["このゲーム","kono gēmu","This game"]]],
  "つまらない":["boring",[["この映画","kono eiga","This movie"],["その本","sono hon","That book"],["今日の授業","kyō no jugyō","Today's lesson"],["この漫画","kono manga","This manga"],["このゲーム","kono gēmu","This game"]]],
  "新しい":["new",[["この車","kono kuruma","This car"],["その本","sono hon","That book"],["私の電話","watashi no denwa","My phone"],["あの店","ano mise","That shop"],["この机","kono tsukue","This desk"]]],
  "古い":["old",[["この家","kono ie","This house"],["あの建物","ano tatemono","That building"],["この車","kono kuruma","This car"],["その本","sono hon","That book"],["この時計","kono tokei","This watch"]]],
  "いい":["good",[["今日の天気","kyō no tenki","Today's weather"],["この映画","kono eiga","This movie"],["この計画","kono keikaku","This plan"],["このアイデア","kono aidea","This idea"],["このホテル","kono hoteru","This hotel"]]],
  "悪い":["bad",[["今日の天気","kyō no tenki","Today's weather"],["この道の状態","kono michi no jōtai","The condition of this road"],["今日の結果","kyō no kekka","Today's result"],["この音","kono oto","This sound"],["この計画","kono keikaku","This plan"]]],
  "静か":["quiet",[["この図書館","kono toshokan","This library"],["私の部屋","watashi no heya","My room"],["この公園","kono kōen","This park"],["あの町","ano machi","That town"],["この教室","kono kyōshitsu","This classroom"]]],
  "にぎやか":["lively",[["この町","kono machi","This town"],["駅の前","eki no mae","The area in front of the station"],["この市場","kono ichiba","This market"],["その店","sono mise","That shop"],["この公園","kono kōen","This park"]]],
  "きれい":["beautiful",[["この公園","kono kōen","This park"],["この花","kono hana","This flower"],["あの海","ano umi","That sea"],["今日の空","kyō no sora","Today's sky"],["この部屋","kono heya","This room"]]],
  "元気":["well",[["私","watashi","I"],["母","haha","My mother"],["父","chichi","My father"],["この犬","kono inu","This dog"],["娘","musume","My daughter"]]],
  "お元気":["well",[["お父さん","otōsan","Your father"],["お母さん","okāsan","Your mother"],["先生","sensei","Your teacher"],["おばあさん","obāsan","Your grandmother"],["おじいさん","ojīsan","Your grandfather"]]],
  "だめ":["not acceptable",[["この方法","kono hōhō","This method"],["この答え","kono kotae","This answer"],["この計画","kono keikaku","This plan"],["それ","sore","That"],["この時間","kono jikan","This time"]]],
  "暖かい":["warm",[["この部屋","kono heya","This room"],["沖縄","okinawa","Okinawa"],["この教室","kono kyōshitsu","This classroom"],["この家","kono ie","This house"],["外","soto","It outside"]]],
  "涼しい":["cool",[["この部屋","kono heya","This room"],["この公園","kono kōen","This park"],["長野","nagano","Nagano"],["この教室","kono kyōshitsu","This classroom"],["外","soto","It outside"]]]
};
const preferenceSubjects=[["納豆","nattō","natto"],["日本の料理","nihon no ryōri","Japanese food"],["コーヒー","kōhī","coffee"],["サッカー","sakkā","soccer"],["映画","eiga","movies"]];
function adjectiveContextExamples(word,form=null){
  const jp=dictionaryHead(word.jp),ro=word.romaji.trim();
  if(!["adj","na"].includes(word.type)||!jp||!ro)return [];
  const label=(form?.label||"Present").toLowerCase();
  const past=label.startsWith("past"),negative=label.includes("negative");
  const target=form?[[form.jp,word.type,form.ro]]:[[jp,word.type,ro],["です","end","desu"]];
  const pref={"好き":["like","liked"],"大好き":["love","loved"],"嫌い":["dislike","disliked"],"大嫌い":["really dislike","really disliked"],"おすき":["like","liked"]}[jp];
  if(pref){
    const predicate=negative?(past?"didn't ":"don't ")+pref[0]:past?pref[1]:pref[0];
    const question=jp==="おすき"&&!form?.casual;
    return preferenceSubjects.map(([j,r,e])=>({
      tokens:[[j,"noun",r],["が","part","ga"],...target,...(question?[["か","part","ka"]]:[])],
      en:question?(past?(negative?"Didn't you ":"Did you "):(negative?"Don't you ":"Do you "))+pref[0]+" "+e+"?":"I "+predicate+" "+e+"."
    }));
  }
  const context=adjectiveSentenceContexts[jp];
  if(!context)return [];
  const [predicate,subjects]=context;
  return subjects.map(([j,r,e,individualPredicate])=>{
    const first=e==="I";
    const outside=e==="It outside";
    const subject=outside?"It":e;
    const be=past?"was":first?"am":"is";
    const question=jp==="お元気"&&!form?.casual;
    const meaning=jp==="だめ"?(negative?"acceptable":"not acceptable"):((negative?"not ":"")+(individualPredicate||predicate));
    const en=question?(be[0].toUpperCase()+be.slice(1)+" "+subject.toLowerCase().replace(/^your /,"your ")+" "+meaning+"?"):subject+" "+be+" "+meaning+(outside?" outside":"")+".";
    return {tokens:[[j,"noun",r],["は","part","wa"],...target,...(question?[["か","part","ka"]]:[])],en};
  });
}
// Add original contextual practice for vocabulary not used in a full lesson sentence.
function contextualWordPractice(word){
  const jp=dictionaryHead(word.jp).split(/[／/]/)[0].trim();
  const ro=word.romaji.split(/[／/]/)[0].trim();
  if(!jp||!ro)return null;
  const t=[jp,word.type,ro];
  const tokens=pattern=>pattern.split("|").map(piece=>piece==="@"?t:piece.split("~"));
  const make=(pattern,en)=>({tokens:tokens(pattern),en});
  const first=(pattern,en)=>make("@|"+pattern,en);
  const action=(verb,reading,en)=>make("毎日~time~mainichi|@|を~part~o|"+verb+"~verb~"+reading,en);
  const named={
    "氏名":["@|を~part~o|書いてください~verb~kaite kudasai","Please write your full name."],
    "国":["あなたの~phrase~anata no|@|は~part~wa|どこ~noun~doko|です~end~desu|か~part~ka","Which country are you from?"],
    "日本人":["私の友達~noun~watashi no tomodachi|は~part~wa|@|です~end~desu","My friend is Japanese."],
    "外国":["@|へ~part~e|旅行します~suruverb~ryokō shimasu","I will travel abroad."],
    "外国人":["あの人~noun~ano hito|は~part~wa|@|です~end~desu","That person is from another country."],
    "外国語":["毎日~time~mainichi|@|を~part~o|勉強します~suruverb~benkyō shimasu","I study a foreign language every day."],
    "質問":["先生~noun~sensei|に~part~ni|@|を~part~o|します~verb~shimasu","I ask the teacher a question."],
    "友達":["明日~time~ashita|@|と~part~to|会います~verb~aimasu","I'll meet a friend tomorrow."],
    "クラスメイト":["@|と~part~to|日本語~noun~nihongo|を~part~o|勉強します~suruverb~benkyō shimasu","I study Japanese with a classmate."],
    "同僚":["@|と~part~to|昼ご飯~noun~hirugohan|を~part~o|食べます~verb~tabemasu","I eat lunch with a colleague."],
    "病気":["@|で~part~de|学校~noun~gakkō|を~part~o|休みました~verb~yasumimashita","I missed school because of illness."],
    "場所":["この~phrase~kono|@|は~part~wa|静か~na~shizuka|です~end~desu","This place is quiet."],
    "トイレ":["@|は~part~wa|どこ~noun~doko|です~end~desu|か~part~ka","Where is the restroom?"],
    "お手洗い":["@|は~part~wa|どこ~noun~doko|です~end~desu|か~part~ka","Where is the restroom?"],
    "ビル":["この~phrase~kono|@|は~part~wa|高い~adj~takai|です~end~desu","This building is tall."],
    "テレビ":["夜~time~yoru|@|を~part~o|見ます~verb~mimasu","I watch television at night."],
    "電話":["友達~noun~tomodachi|に~part~ni|@|を~part~o|します~verb~shimasu","I call my friend."],
    "味":["この料理~noun~kono ryōri|の~part~no|@|が~part~ga|好き~na~suki|です~end~desu","I like the flavor of this dish."],
    "口":["@|を~part~o|開けてください~verb~akete kudasai","Please open your mouth."],
    "あと":["パン~noun~pan|と~part~to|@|牛乳~noun~gyūnyū|を~part~o|買います~verb~kaimasu","I'll buy bread and also milk."],
    "それと":["パン~noun~pan|を~part~o|ください。~verb~kudasai.|@|牛乳~noun~gyūnyū|も~part~mo|ください~verb~kudasai","Bread, please. And milk too, please."],
    "猫":["家~noun~ie|に~part~ni|@|が~part~ga|います~verb~imasu","There is a cat at home."],
    "雪":["昨日~time~kinō|@|が~part~ga|降りました~verb~furimashita","It snowed yesterday."],
    "天気予報":["毎朝~time~maiasa|@|を~part~o|見ます~verb~mimasu","I check the weather forecast every morning."],
    "おいくつ":["お子さん~noun~okosan|は~part~wa|@|です~end~desu|か~part~ka","How old is your child?"],
    "歳":["弟~noun~otōto|は~part~wa|20~time~ni-jū|@|です~end~desu","My younger brother is 20 years old."],
    "こどもの日":["@|は~part~wa|5月5日~time~gogatsu itsuka|です~end~desu","Children's Day is on May 5."],
    "初詣":["家族~noun~kazoku|と~part~to|@|に~part~ni|行きます~verb~ikimasu","I will go on the first shrine visit of the year with my family."],
    "こいのぼり":["庭~noun~niwa|に~part~ni|@|が~part~ga|あります~verb~arimasu","There are carp streamers in the garden."],
    "か月":["日本~noun~nihon|に~part~ni|3~time~san|@|住んでいます~verb~sunde imasu","I have lived in Japan for three months."],
    "年":["日本語~noun~nihongo|を~part~o|3~time~san|@|勉強しています~suruverb~benkyō shite imasu","I have been studying Japanese for three years."],
    "青":["このシャツ~noun~kono shatsu|の~part~no|色~noun~iro|は~part~wa|@|です~end~desu","The color of this shirt is blue."],
    "鯉":["池~noun~ike|に~part~ni|@|が~part~ga|います~verb~imasu","There are carp in the pond."],
    "家具":["新しい~adj~atarashii|@|を~part~o|買いました~verb~kaimashita","I bought new furniture."],
    "空気":["山~noun~yama|の~part~no|@|は~part~wa|きれい~na~kirei|です~end~desu","The air in the mountains is clean."],
    "足":["昨日~time~kinō|から~part~kara|@|が~part~ga|痛い~adj~itai|です~end~desu","My leg has hurt since yesterday."],
    "エッセー":["日本語~noun~nihongo|で~part~de|@|を~part~o|書きます~verb~kakimasu","I write an essay in Japanese."],
    "象":["動物園~noun~dōbutsuen|で~part~de|@|を~part~o|見ました~verb~mimashita","I saw an elephant at the zoo."],
    "月":["夜~time~yoru|に~part~ni|@|を~part~o|見ます~verb~mimasu","I look at the moon at night."],
    "紙幣":["財布~noun~saifu|に~part~ni|@|が~part~ga|あります~verb~arimasu","There are banknotes in my wallet."],
    "台風":["明日~time~ashita|@|が~part~ga|来ます~verb~kimasu","A typhoon is coming tomorrow."],
    "ほっぺ":["子供~noun~kodomo|の~part~no|@|は~part~wa|赤い~adj~akai|です~end~desu","The child's cheeks are red."],
    "格好":["その~phrase~sono|@|は~part~wa|かっこいい~adj~kakkoii|です~end~desu","That outfit looks cool."],
    "マイアミ":["来年~time~rainen|@|へ~part~e|行きます~verb~ikimasu","I'll go to Miami next year."],
    "ユネスコ":["@|は~part~wa|国際機関~noun~kokusai kikan|です~end~desu","UNESCO is an international organization."],
    "習字":["学校~noun~gakkō|で~part~de|@|を~part~o|習います~verb~naraimasu","I learn calligraphy at school."],
    "入院":["父~noun~chichi|は~part~wa|昨日~time~kinō|@|しました~verb~shimashita","My father was admitted to hospital yesterday."],
    "まだ":["@|宿題~noun~shukudai|が~part~ga|終わっていません~verb~owatte imasen","I haven't finished my homework yet."],
    "元旦":["@|に~part~ni|家族~noun~kazoku|と~part~to|会います~verb~aimasu","I meet my family on New Year's Day."],
    "四季":["日本~noun~nihon|には~part~ni wa|@|が~part~ga|あります~verb~arimasu","Japan has four seasons."],
    "文字":["この~phrase~kono|@|を~part~o|読めます~verb~yomemasu|か~part~ka","Can you read this character?"],
    "風":["今日~time~kyō|は~part~wa|@|が~part~ga|強い~adj~tsuyoi|です~end~desu","The wind is strong today."],
    "雷":["昨夜~time~sakuya|@|が~part~ga|鳴りました~verb~narimashita","There was thunder last night."],
    "形":["この箱~noun~kono hako|の~part~no|@|は~part~wa|四角~noun~shikaku|です~end~desu","This box is square in shape."],
    "菊":["庭~noun~niwa|に~part~ni|@|が~part~ga|咲いています~verb~saite imasu","Chrysanthemums are blooming in the garden."],
    "恋":["彼女~noun~kanojo|は~part~wa|@|を~part~o|しています~verb~shite imasu","She is in love."],
    "語彙":["毎日~time~mainichi|日本語~noun~nihongo|の~part~no|@|を~part~o|増やします~verb~fuyashimasu","I build my Japanese vocabulary every day."],
    "レール":["電車~noun~densha|は~part~wa|@|の上~noun~no ue|を~part~o|走ります~verb~hashirimasu","Trains run on rails."],
    "三角":["この紙~noun~kono kami|を~part~o|@|に~part~ni|折ります~verb~orimasu","I fold this paper into a triangle."],
    "いたす":["私~noun~watashi|が~part~ga|ご案内~noun~go-annai|を~part~o|いたします~verb~itashimasu","I will show you the way (humble)."]
  };
  if(named[jp])return make(...named[jp]);
  const greetings={
    "おはようございます":["今日~time~kyō|は~part~wa|寒い~adj~samui|です~end~desu","Good morning. It's cold today."],
    "こんにちは":["いい~adj~ii|天気~noun~tenki|です~end~desu|ね~part~ne","Hello. Nice weather, isn't it?"],
    "こんばんは":["今日~time~kyō|は~part~wa|寒い~adj~samui|です~end~desu","Good evening. It's cold today."],
    "おやすみなさい":["また明日~phrase~mata ashita|会いましょう~verb~aimashō","Good night. Let's meet again tomorrow."],
    "さようなら":["また~adv~mata|会いましょう~verb~aimashō","Goodbye. Let's meet again."],
    "また明日":["学校~noun~gakkō|で~part~de|会いましょう~verb~aimashō","See you tomorrow. Let's meet at school."],
    "すみません":["駅~noun~eki|は~part~wa|どこ~noun~doko|です~end~desu|か~part~ka","Excuse me. Where is the station?"],
    "はい、どうぞ":["ここ~noun~koko|に~part~ni|座ってください~verb~suwatte kudasai","Yes, of course. Please sit here."],
    "行ってきます":["夕方~time~yūgata|に~part~ni|帰ります~verb~kaerimasu","I'm off. I'll be back this evening."],
    "行ってらっしゃい":["気をつけてください~phrase~ki o tsukete kudasai","Take care. Please be careful."],
    "ただいま":["今日~time~kyō|は~part~wa|疲れました~verb~tsukaremashita","I'm home. I'm tired today."],
    "おかえりなさい":["夕食~noun~yūshoku|の~part~no|準備~noun~junbi|が~part~ga|できました~verb~dekimashita","Welcome home. Dinner is ready."],
    "いただきます":["今日の夕食~noun~kyō no yūshoku|は~part~wa|カレー~noun~karē|です~end~desu","Let's eat. Today's dinner is curry."],
    "ごちそうさまでした":["とても~adv~totemo|おいしかった~adj~oishikatta|です~end~desu","Thank you for the meal. It was very delicious."],
    "おつかれさまでした":["明日~time~ashita|も~part~mo|頑張りましょう~verb~ganbarimashō","Thank you for your hard work. Let's do our best tomorrow too."],
    "はじめまして":["私~noun~watashi|は~part~wa|ヤルダ~noun~Yaruda|です~end~desu","Nice to meet you. I'm Jarda."],
    "どうぞよろしくお願いします":["これから~adv~korekara|一緒に~adv~issho ni|勉強しましょう~suruverb~benkyō shimashō","Nice to meet you. Let's study together from now on."]
  };
  if(greetings[jp]){
    const [pattern,en]=greetings[jp];const e=first(pattern,en);
    e.tokens[0]=[jp+"。",word.type,ro+"."];
    return e;
  }
  if(/^Language names/.test(word.group||""))return action("勉強します","benkyō shimasu","I study "+word.en+" every day.");
  if(/^(毎年|毎週|毎月|先々週|先週|今週|来週|再来週|先々月|先月|今月|来月|再来月|週末)$/.test(jp)){
    const past=jp.startsWith("先"),recurring=jp.startsWith("毎");
    const v=past?"旅行しました":"旅行します",r=past?"ryokō shimashita":"ryokō shimasu";
    return first(v+"~suruverb~"+r,"I "+(past?"traveled":recurring?"travel":"will travel")+" "+(jp==="週末"?"on the weekend":word.en)+".");
  }
  if(/^(?:\d+|[一二三四五六七八九十百千]+)$/.test(jp))return make("問題~noun~mondai|の~part~no|答え~noun~kotae|は~part~wa|@|です~end~desu","The answer to the question is "+word.en+".");
  if(/^[一二三四五六七八九十]+人$/.test(jp))return make("教室~noun~kyōshitsu|に~part~ni|@|います~verb~imasu","There "+(jp==="一人"?"is":"are")+" "+word.en+" in the classroom.");
  if(/^\d+歳$/.test(jp))return make("弟~noun~otōto|は~part~wa|@|です~end~desu","My younger brother is "+word.en+".");
  const family={"祖父":"My grandfather","祖母":"My grandmother","父親":"My father","母親":"My mother","兄弟":"My sibling","妻":"My wife","息子":"My son","娘":"My daughter","母ちゃん":"Mom","父ちゃん":"Dad","じいちゃん":"Grandpa","ばあちゃん":"Grandma","兄ちゃん":"My big brother","姉ちゃん":"My big sister","旦那":"My husband"};
  if(family[jp])return first("は~part~wa|日本~noun~nihon|に~part~ni|住んでいます~verb~sunde imasu",family[jp]+" lives in Japan.");
  const politeFamily={"おじいさん":"your grandfather","おばあさん":"your grandmother","お兄さん":"your older brother","お姉さん":"your older sister","弟さん":"your younger brother","妹さん":"your younger sister","奥さん":"your wife"};
  if(politeFamily[jp])return first("は~part~wa|日本~noun~nihon|に~part~ni|住んでいます~verb~sunde imasu|か~part~ka","Does "+politeFamily[jp]+" live in Japan?");
  const locations={"教室":"the classroom","事務所":"the office","コンビニ":"the convenience store","カフェ":"a café"};
  if(locations[jp])return make("今~time~ima|から~part~kara|@|へ~part~e|行きます~verb~ikimasu","I'm going to "+locations[jp]+" now.");
  const food={"スパゲティー":"spaghetti","朝ご飯":"breakfast","トースト":"toast","サンドイッチ":"a sandwich","おにぎり":"a rice ball","牛肉":"beef","豚肉":"pork","鶏肉":"chicken","日本料理":"Japanese food","和食":"Japanese-style food","洋食":"Western-style food","中華料理":"Chinese food","弁当":"a packed lunch","カレーライス":"curry and rice","スープ":"soup","もも":"a peach","すもも":"a plum","すいか":"watermelon","メロン":"melon","さくらんぼ":"cherries","パイナップル":"pineapple","かき":"a persimmon","キウイ":"kiwifruit","グレープフルーツ":"grapefruit","なし":"a pear","ドリアン":"durian","貝":"shellfish","牡蠣":"oysters","サザエ":"turban shell","ポテト":"fries"};
  if(food[jp])return make("昨日~time~kinō|@|を~part~o|食べました~verb~tabemashita","I ate "+food[jp]+" yesterday.");
  const drink={"ミルク":"milk","アイスティー":"iced tea","アイスコーヒー":"iced coffee","日本酒":"sake","赤ワイン":"red wine","白ワイン":"white wine","ウイスキー":"whisky"};
  if(drink[jp])return make("昨日~time~kinō|@|を~part~o|飲みました~verb~nomimashita","I drank "+drink[jp]+" yesterday.");
  const purchases={"服":"clothes","浴衣":"a yukata","ワンピース":"a dress","シャープペンシル":"a mechanical pencil","時計":"a watch"};
  if(purchases[jp])return make("昨日~time~kinō|@|を~part~o|買いました~verb~kaimashita","I bought "+purchases[jp]+" yesterday.");
  const hobbies={"ドラマ":["見ます","mimasu","watch TV dramas"],"音楽":["聞きます","kikimasu","listen to music"],"漫画":["読みます","yomimasu","read manga"],"ラジオ":["聞きます","kikimasu","listen to the radio"],"シンフォニー":["聞きます","kikimasu","listen to a symphony"]};
  if(hobbies[jp]){const [v,r,e]=hobbies[jp];return action(v,r,"I "+e+" every day.");}
  const activities={"食事":"have a meal","買い物":"go shopping","ジョギング":"go jogging"};
  if(activities[jp])return make("友達~noun~tomodachi|と~part~to|@|を~part~o|します~verb~shimasu","I "+activities[jp]+" with a friend.");
  return null;
}

// Five distinct contextual examples per vocabulary entry. Patterns are grouped
// by meaning, never applied indiscriminately to unrelated parts of speech.
function additionalVocabularyExamples(word){
  const jp=dictionaryHead(word.jp).split(/[／/]/)[0].trim();
  const ro=word.romaji.split(/[／/]/)[0].trim();
  const target=[jp,word.type,ro];
  const parts={"は":"wa","が":"ga","を":"o","に":"ni","へ":"e","で":"de","と":"to","の":"no","も":"mo","から":"kara","まで":"made","か":"ka","ね":"ne","です":"desu","でした":"deshita","ですか":"desu ka"};
  const make=(pattern,en)=>({tokens:pattern.split("|").map(x=>{
    if(x==="@")return [...target];
    const [j,r,type]=x.split("~");
    if(r)return [j,type||"noun",r];
    return [j,/^です|^でした/.test(j)?"end":"part",parts[j]||j];
  }),en});
  const fill=(patterns,meaning=word.en)=>patterns.map(([p,e])=>make(p,e.replaceAll("$",meaning)));
  const group=String(word.group||"");
  const has=(list)=>list.split(" ").includes(jp);
  const food=has("食べ物 スパゲティー パスタ ピザ ハンバーガー 野菜 ご飯 パン トースト サンドイッチ おにぎり 牛肉 豚肉 鶏肉 日本料理 和食 洋食 中華料理 弁当 納豆 カレー カレーライス 果物 スープ 貝 牡蠣 サザエ ポテト")||group.startsWith("Fruit from");
  if(food){
    const gloss={"食べ物":"food","ご飯":"rice","弁当":"a packed lunch","納豆":"natto","カレーライス":"curry and rice","貝":"shellfish","牡蠣":"oysters","サザエ":"turban shell","ポテト":"fries","スープ":"soup","りんご":"apples","バナナ":"bananas","みかん":"mandarins","いちご":"strawberries","もも":"peaches","すもも":"Japanese plums","かき":"persimmons","なし":"pears","キウイ":"kiwifruit","ハンバーガー":"a hamburger","サンドイッチ":"a sandwich","おにぎり":"a rice ball"}[jp]||word.en;
    return fill([
      ["昨日~kinō~time|@|を|食べました~tabemashita~verb","I ate $ yesterday."],
      ["@|が|好き~suki~na|です","I enjoy eating $."],
      ["今日~kyō~time|は|@|を|食べます~tabemasu~verb","I will eat $ today."],
      ["友達~tomodachi|と|@|を|食べます~tabemasu~verb","I'll eat $ with a friend."],
      ["@|を|食べます~tabemasu~verb|か","Will you eat $?"]
    ],gloss);
  }
  if(has("朝ご飯 昼ご飯 晩ご飯")){
    const m={"朝ご飯":"breakfast","昼ご飯":"lunch","晩ご飯":"dinner"}[jp];
    return fill([["家~ie|で|@|を|食べます~tabemasu~verb","I eat $ at home."],["昨日~kinō~time|は|友達~tomodachi|と|@|を|食べました~tabemashita~verb","I had $ with a friend yesterday."],["@|は|何時~nanji~time|ですか","What time is $?"],["今日~kyō~time|の|@|は|何~nani|ですか","What's for $ today?"],["明日~ashita~time|も|@|を|食べます~tabemasu~verb","I will eat $ tomorrow too."]],m);
  }
  if(group.startsWith("Drinks")||has("飲み物")){
    const m={"飲み物":"a drink","酒":"alcohol","日本酒":"sake","牛乳":"milk","アイスティー":"iced tea","アイスコーヒー":"iced coffee"}[jp]||word.en;
    return fill([["昨日~kinō~time|@|を|飲みました~nomimashita~verb","I drank $ yesterday."],["@|を|ください~kudasai~verb","I'd like $, please."],["今日~kyō~time|は|@|を|飲みます~nomimasu~verb","I will drink $ today."],["友達~tomodachi|と|@|を|飲みます~nomimasu~verb","I'll drink $ with a friend."],["@|を|飲みます~nomimasu~verb|か","Would you like to drink $?"]],m);
  }
  if(group==="Clothing vocabulary"||has("ワンピース 傘 机 スマホ 時計 家具 シャープペンシル")){
    const m={"服":"clothes","Tシャツ":"a T-shirt","ズボン":"trousers","スカート":"a skirt","着物":"a kimono","浴衣":"a yukata","靴下":"socks","ワンピース":"a dress","傘":"an umbrella","机":"a desk","スマホ":"a smartphone","時計":"a watch","家具":"furniture","シャープペンシル":"a mechanical pencil"}[jp]||word.en;
    return fill([["昨日~kinō~time|@|を|買いました~kaimashita~verb","I bought $ yesterday."],["@|を|探しています~sagashite imasu~verb","I'm looking for $."],["店~mise|で|@|を|見ました~mimashita~verb","I saw $ in a shop."],["@|は|どこ~doko|に|あります~arimasu~verb|か","Where can I find $?"],["明日~ashita~time|@|を|買います~kaimasu~verb","I will buy $ tomorrow."]],m);
  }
  if(has("本屋 映画館 病院 駅 レストラン 空港 教室 事務所 コンビニ 喫茶店 カフェ 銀行 郵便局 図書館 店")){
    const m={"本屋":"the bookstore","映画館":"the cinema","病院":"the hospital","駅":"the station","レストラン":"a restaurant","空港":"the airport","教室":"the classroom","事務所":"the office","コンビニ":"the convenience store","喫茶店":"a coffee shop","カフェ":"a café","銀行":"the bank","郵便局":"the post office","図書館":"the library","店":"the shop"}[jp];
    return fill([["明日~ashita~time|@|へ|行きます~ikimasu~verb","I'll go to $ tomorrow."],["@|は|どこ~doko|に|あります~arimasu~verb|か","Where is $?"],["友達~tomodachi|と|@|へ|行きます~ikimasu~verb","I will go to $ with a friend."],["昨日~kinō~time|@|へ|行きました~ikimashita~verb","I went to $ yesterday."],["今日~kyō~time|@|へ|行きます~ikimasu~verb|か","Will you go to $ today?"]],m);
  }
  if(has("トイレ お手洗い")){
    return fill([["@|は|どこ~doko|ですか","Where is the restroom?"],["すみません~sumimasen~phrase|@|を|借りてもいいですか~karite mo ii desu ka~verb","Excuse me, may I use the restroom?"],["駅~eki|に|@|が|あります~arimasu~verb|か","Is there a restroom at the station?"],["@|へ|行ってきます~itte kimasu~verb","I'll go to the restroom."],["この店~kono mise|の|@|は|きれい~kirei~na|です","The restroom in this shop is clean."]]);
  }
  if(has("日本 外国 アメリカ 渋谷 新宿 マイアミ 守谷 東京 チェコ イギリス")){
    const m={"外国":"a foreign country","チェコ":"Czechia","イギリス":"the UK","アメリカ":"the US","守谷":"Moriya"}[jp]||word.en;
    return fill([["来年~rainen~time|@|へ|行きます~ikimasu~verb","I'll go to $ next year."],["@|に|友達~tomodachi|が|います~imasu~verb","I have a friend in $."],["去年~kyonen~time|@|へ|行きました~ikimashita~verb","I went to $ last year."],["@|で|写真~shashin|を|撮りました~torimashita~verb","I took photos in $."],["明日~ashita~time|@|へ|行きます~ikimasu~verb|か","Will you go to $ tomorrow?"]],m);
  }
  if(has("外国語 英語 ネパール語 ヒンディー語 タミル語 ドイツ語")){
    const m=jp==="外国語"?"a foreign language":word.en;
    return fill([["毎日~mainichi~time|@|を|勉強します~benkyō shimasu~suruverb","I study $ every day."],["@|が|少し~sukoshi~adv|話せます~hanasemasu~verb",jp==="外国語"?"I can speak a bit of a foreign language.":"I can speak a little $."],["@|で|話しましょう~hanashimashō~verb","Let's speak in $."],["学校~gakkō|で|@|を|習います~naraimasu~verb","I learn $ at school."],["@|を|話すのは難しいです~hanasu no wa muzukashii desu~phrase","Speaking $ is difficult."]],m);
  }
  if(has("卓球 サッカー 野球 相撲 クリケット")){
    const m=jp==="野球"?"baseball":word.en;
    return fill([["@|が|好き~suki~na|です","I like $."],["テレビ~terebi|で|@|を|見ました~mimashita~verb","I watched $ on TV."],["友達~tomodachi|と|@|を|します~shimasu~verb",jp==="相撲"?"I practice sumo with a friend.":"I play $ with a friend."],["今日~kyō~time|@|を|見ます~mimasu~verb","I will watch $ today."],["明日~ashita~time|@|を|見ます~mimasu~verb","I will watch $ tomorrow."]],m);
  }
  const family={"家族":"my family","ご家族":"your family","祖父":"my grandfather","おじいさん":"your grandfather","祖母":"my grandmother","おばあさん":"your grandmother","父":"my father","父親":"my father","お父さん":"your father","母":"my mother","母親":"my mother","お母さん":"your mother","両親":"my parents","ご両親":"your parents","兄":"my older brother","お兄さん":"your older brother","姉":"my older sister","お姉さん":"your older sister","弟":"my younger brother","弟さん":"your younger brother","妹":"my younger sister","妹さん":"your younger sister","兄弟":"my siblings","ご兄弟":"your siblings","妻":"my wife","息子":"my son","娘":"my daughter","ご主人":"your husband","お子さん":"your child","夫":"my husband","母ちゃん":"Mom","父ちゃん":"Dad","じいちゃん":"Grandpa","ばあちゃん":"Grandma","兄ちゃん":"my big brother","姉ちゃん":"my big sister","旦那":"my husband","奥さん":"your wife"};
  if(casualFamilyGlosses[jp]){
    const person={"母ちゃん":"Mom","父ちゃん":"Dad","じいちゃん":"Grandpa","ばあちゃん":"Grandma","兄ちゃん":"Big brother","姉ちゃん":"Big sister"}[jp];
    return fill([
      ["@|おはよう~ohayō~phrase","Good morning, $."],
      ["@|元気？~genki?~na","$, how are you?"],
      ["@|ちょっと~chotto~adv|来て~kite~verb","$, come here for a second."],
      ["@|一緒に~issho ni~adv|ご飯~gohan|食べよう~tabeyō~verb","$, let's eat together."],
      ["@|ありがとう~arigatō~phrase","Thanks, $."]
    ],person).map(sentence=>{sentence.tokens[0][0]+="、";sentence.tokens[0][2]+=",";return sentence});
  }
  if(family[jp]){
    const person=family[jp],plural=/parents|siblings/.test(person),own=!person.startsWith("your"),be=plural?"are":"is",have=plural?"Do":"Does",s=plural?"":"s",cap=person[0].toUpperCase()+person.slice(1);
    if(jp==="兄弟")return fill([
      ["@|が|二人~futari~time|います~imasu~verb","I have two siblings."],
      ["@|と|ご飯~gohan|を|食べます~tabemasu~verb","I eat with my siblings."],
      ["@|は|家~ie|に|います~imasu~verb","My siblings are at home."],
      ["昨日~kinō~time|@|と|公園~kōen|へ|行きました~ikimashita~verb","Yesterday I went to the park with my siblings."],
      ["@|は|日本~nihon|に|住んでいます~sunde imasu~verb","My siblings live in Japan."]
    ]);
    if(jp==="ご兄弟")return fill([
      ["@|が|います~imasu~verb|か","Do you have any siblings?"],
      ["@|は|何人~nannin~time|ですか","How many siblings do you have?"],
      ["@|は|お元気~ogenki~na|ですか","Are your siblings well?"],
      ["@|は|家~ie|に|います~imasu~verb|か","Are your siblings at home?"],
      ["@|は|日本~nihon|に|住んでいます~sunde imasu~verb|か","Do your siblings live in Japan?"]
    ]);
    if(!own)return fill([["@|は|日本~nihon|に|住んでいます~sunde imasu~verb|か",have+" $ live in Japan?"],["@|は|お元気~ogenki~na|ですか","How "+be+" $?"],["@|は|どこ~doko|に|います~imasu~verb|か","Where "+be+" $?"],["@|は|家~ie|に|います~imasu~verb|か",be[0].toUpperCase()+be.slice(1)+" $ at home?"],["@|と|ご飯~gohan|を|食べます~tabemasu~verb|か","Will you eat with $?"]],person);
    return fill([["@|は|日本~nihon|に|住んでいます~sunde imasu~verb",cap+" live"+s+" in Japan."],["昨日~kinō~time|@|と|公園~kōen|へ|行きました~ikimashita~verb","I went to the park with $ yesterday."],["@|と|ご飯~gohan|を|食べます~tabemasu~verb","I'll eat with $."],["@|は|家~ie|に|います~imasu~verb",cap+" "+be+" at home."],["@|は|元気~genki~na|です",cap+" "+be+" well."]],person);
  }
  if(has("日本人 外国人 アメリカ人 学生 先生 会社員 友達 クラスメイト 同僚")){
    const m={"日本人":"a Japanese person","外国人":"a person from abroad","アメリカ人":"an American","学生":"a student","先生":"a teacher","会社員":"a company employee","友達":"a friend","クラスメイト":"a classmate","同僚":"a colleague"}[jp];
    return fill([["こちら~kochira|は|@|です","This person is $."],["昨日~kinō~time|@|と|映画~eiga|を|見ました~mimashita~verb","I watched a movie with $ yesterday."],["@|と|ご飯~gohan|を|食べました~tabemashita~verb","I ate with $."],["今日~kyō~time|@|と|公園~kōen|へ|行きます~ikimasu~verb","I will go to the park with $ today."],["@|と|日本語~nihongo|を|勉強します~benkyō shimasu~suruverb","I study Japanese with $."]],m);
  }
  if(/^[月火水木金土日]曜日$/.test(jp)||/^\d+月$/.test(jp)||/^\d+日$/.test(jp)||has("土日 週末")){
    const e=word.en,when=/曜日$/.test(jp)?"on "+e:/月$/.test(jp)?"in "+e:/日$/.test(jp)?"on the "+jp.slice(0,-1)+((n=>n%100>=11&&n%100<=13?"th":({1:"st",2:"nd",3:"rd"}[n%10]||"th"))(Number(jp.slice(0,-1)))):"on the weekend";
    return fill([["@|に|友達~tomodachi|と|ご飯~gohan|を|食べます~tabemasu~verb","I will eat with a friend $."],["@|に|買い物します~kaimono shimasu~suruverb","I'll go shopping $."],["@|に|病院~byōin|へ|行きます~ikimasu~verb","I'll go to the hospital $."],["@|に|映画~eiga|を|見ます~mimasu~verb","I'll watch a movie $."],["@|に|公園~kōen|へ|行きます~ikimasu~verb","I will go to the park $."]],when);
  }
  if(has("今朝 今晩 ゆうべ 毎朝 毎晩 一昨日 明後日 一昨年 去年 今年 来年 再来年 毎年 先々週 先週 今週 来週 再来週 先々月 先月 今月 来月 再来月 毎週 毎月 朝")){
    const past=/^(今朝|ゆうべ|一昨日|一昨年|去年|先)/.test(jp),recurring=jp.startsWith("毎")||jp==="朝";
    const when=jp==="朝"?"in the morning":word.en;
    const verbs=[["本~hon|を","読みます","yomimasu","読みました","yomimashita","read a book","read a book"],["日本語~nihongo|を","勉強します","benkyō shimasu","勉強しました","benkyō shimashita","study Japanese","studied Japanese"],["友達~tomodachi|と|話します~hanashimasu~verb","","","話しました","hanashimashita","talk to a friend","talked to a friend"],["音楽~ongaku|を","聞きます","kikimasu","聞きました","kikimashita","listen to music","listened to music"],["公園~kōen|へ","行きます","ikimasu","行きました","ikimashita","go to the park","went to the park"]];
    // Longer periods are better with events than momentary activities.
    const long=/年|月|週/.test(jp);
    const series=long?[["日本語~nihongo|を","勉強します","benkyō shimasu","勉強しました","benkyō shimashita","study Japanese","studied Japanese"],["友達~tomodachi|と|ご飯~gohan|を","食べます","tabemasu","食べました","tabemashita","eat with a friend","ate with a friend"],["日本~nihon|へ","行きます","ikimasu","行きました","ikimashita","go to Japan","went to Japan"],["本~hon|を","買います","kaimasu","買いました","kaimashita","buy a book","bought a book"],["家族~kazoku|と|映画~eiga|を","見ます","mimasu","見ました","mimashita","watch a movie with my family","watched a movie with my family"]]:verbs;
    return series.map(([p,v,r,vp,rp,en,ep])=>make("@|"+(v?p+"|"+(past?vp:v)+"~"+(past?rp:r)+"~verb":past?"友達~tomodachi|と|"+vp+"~"+rp+"~verb":p),"I "+(past?ep:recurring?en:"will "+en)+" "+when+"."));
  }
  if(/^[一二三四五六七八九十]+人$/.test(jp)){
    const single=jp==="一人",m=word.en,be=single?"is":"are";
    return fill([["教室~kyōshitsu|に|@|います~imasu~verb","There "+be+" $ in the classroom."],["学生~gakusei|が|@|来ました~kimashita~verb",single?"One student arrived.":m.replace("people","students")+" arrived."],["家族~kazoku|は|@|です","There "+be+" $ in my family."],["今日~kyō~time|は|@|で|食事します~shokuji shimasu~suruverb",single?"I'll eat alone today.":"Today, $ will eat together."],["予約~yoyaku|は|@|です","The reservation is for $."]],m);
  }
  if(/^\d+歳$/.test(jp)){
    const age=Number(jp.slice(0,-1));
    const subject=age<5?"子供":age<13?"息子":age<20?"弟":"友達",reading=age<5?"kodomo":age<13?"musuko":age<20?"otōto":"tomodachi",en=age<5?"My child":age<13?"My son":age<20?"My younger brother":"My friend";
    return fill([[subject+"~"+reading+"|は|@|です",en+" is $."],[subject+"~"+reading+"|は|今年~kotoshi~time|@|に|なります~narimasu~verb",en+" will turn "+age+" this year."],["あの人~ano hito|は|@|ですか","Is that person $?"],[subject+"~"+reading+"|は|今年~kotoshi~time|@|に|なりました~narimashita~verb",en+" turned "+age+" this year."],["@|の|時~toki|の|写真~shashin|です","This is a photo from when I was $."]],word.en);
  }
  if(/^(?:\d+|[一二三四五六七八九十百千]+)$/.test(jp)){
    return fill([["問題~mondai|の|答え~kotae|は|@|です","The answer to the problem is $."],["番号~bangō|は|@|です","The number is $."],["得点~tokuten|は|@|でした~deshita~end","The score was $."],["ここ~koko|に|@|を|書きます~kakimasu~verb","I will write $ here."],["合計~gōkei|は|@|に|なりました~narimashita~verb","The total came to $."]]);
  }
  const season={"春":"spring","夏":"summer","秋":"autumn","冬":"winter"};
  if(season[jp])return fill([["@|が|好き~suki~na|です","I like $."],["@|に|日本~nihon|へ|行きます~ikimasu~verb","I will go to Japan in $."],["@|は|何月~nangatsu~time|から|ですか","What month does $ start in?"],["@|に|家族~kazoku|と|公園~kōen|へ|行きます~ikimasu~verb","I will go to the park with my family in $."],["@|の|写真~shashin|を|撮りました~torimashita~verb","I took photos of $."]],season[jp]);

  // Context-specific dialogues, questions and exceptional words.
  const dialogue={
    "おはようございます":["今日はいい天気ですね~kyō wa ii tenki desu ne~Nice weather today, isn't it?","よく眠れましたか~yoku nemuremashita ka~Did you sleep well?","朝ご飯を食べましたか~asagohan o tabemashita ka~Have you had breakfast?","今日も頑張りましょう~kyō mo ganbarimashō~Let's do our best today too.","今日は早いですね~kyō wa hayai desu ne~You're early today!"],
    "こんにちは":["お元気ですか~ogenki desu ka~How are you?","お久しぶりです~ohisashiburi desu~Long time no see.","今日は暑いですね~kyō wa atsui desu ne~It's hot today, isn't it?","お会いできてうれしいです~oai dekite ureshii desu~I'm glad to see you.","どうぞお入りください~dōzo ohairi kudasai~Please come in."],
    "こんばんは":["お仕事はどうでしたか~oshigoto wa dō deshita ka~How was work?","今日は寒いですね~kyō wa samui desu ne~It's cold today, isn't it?","夕食はもう食べましたか~yūshoku wa mō tabemashita ka~Have you had dinner yet?","どうぞお座りください~dōzo osuwari kudasai~Please have a seat.","今夜は月がきれいですね~konya wa tsuki ga kirei desu ne~The moon is beautiful tonight."],
    "おやすみなさい":["よく休んでください~yoku yasunde kudasai~Get some good rest.","また明日会いましょう~mata ashita aimashō~See you again tomorrow.","明日は早く起きましょう~ashita wa hayaku okimashō~Let's get up early tomorrow.","いい夢を見てね~ii yume o mite ne~Sweet dreams.","電気を消しますね~denki o keshimasu ne~I'll turn off the light."],
    "さようなら":["また会いましょう~mata aimashō~Let's meet again.","気をつけて帰ってください~ki o tsukete kaette kudasai~Get home safely.","今日はありがとうございました~kyō wa arigatō gozaimashita~Thank you for today.","お元気で~ogenki de~Take care.","また来年会いましょう~mata rainen aimashō~Let's meet again next year."],
    "また明日":["学校で会いましょう~gakkō de aimashō~Let's meet at school.","明日は九時ですね~ashita wa kuji desu ne~Nine o'clock tomorrow, right?","今日はもう帰ります~kyō wa mō kaerimasu~I'm going home now.","ゆっくり休んでね~yukkuri yasunde ne~Get some rest.","明日も一緒に勉強しましょう~ashita mo issho ni benkyō shimashō~Let's study together again tomorrow."],
    "すみません":["駅はどこですか~eki wa doko desu ka~Where is the station?","もう一度お願いします~mō ichido onegaishimasu~Could you say it again?","お名前は何ですか~onamae wa nan desu ka~What's your name?","写真を撮ってもいいですか~shashin o totte mo ii desu ka~May I take a photo?","遅くなりました~osoku narimashita~I'm late."],
    "はい、どうぞ":["ここに座ってください~koko ni suwatte kudasai~Please sit here.","このペンを使ってください~kono pen o tsukatte kudasai~Please use this pen.","中に入ってください~naka ni haitte kudasai~Please come inside.","お茶を飲んでください~ocha o nonde kudasai~Please have some tea.","もう一枚取ってください~mō ichimai totte kudasai~Please take another one."],
    "行ってきます":["夕方に帰ります~yūgata ni kaerimasu~I'll be back this evening.","今日は学校へ行きます~kyō wa gakkō e ikimasu~I'm going to school today.","帰りに牛乳を買います~kaeri ni gyūnyū o kaimasu~I'll buy milk on the way home.","七時ごろ帰ります~shichiji goro kaerimasu~I'll be back around seven.","今日は少し遅くなります~kyō wa sukoshi osoku narimasu~I'll be a little late today."],
    "行ってらっしゃい":["気をつけてください~ki o tsukete kudasai~Please be careful.","傘を忘れないでね~kasa o wasurenaide ne~Don't forget your umbrella.","帰ったら電話してね~kaettara denwa shite ne~Call me when you get back.","今日も頑張ってね~kyō mo ganbatte ne~Do your best today.","楽しんできてね~tanoshinde kite ne~Have fun."],
    "ただいま":["今日は疲れました~kyō wa tsukaremashita~I'm tired today.","お腹がすきました~onaka ga sukimashita~I'm hungry.","外は寒かったです~soto wa samukatta desu~It was cold outside.","遅くなってごめんね~osoku natte gomen ne~Sorry I'm late.","パンを買ってきました~pan o katte kimashita~I bought some bread."],
    "おかえりなさい":["夕食の準備ができました~yūshoku no junbi ga dekimashita~Dinner is ready.","今日はどうでしたか~kyō wa dō deshita ka~How was your day?","お疲れさまです~otsukaresama desu~You must be tired.","お茶を入れましょうか~ocha o iremashō ka~Shall I make some tea?","ゆっくり休んでください~yukkuri yasunde kudasai~Please get some rest."],
    "いただきます":["今日の夕食はカレーです~kyō no yūshoku wa karē desu~Today's dinner is curry.","おいしそうですね~oishisō desu ne~It looks delicious.","お腹がすきました~onaka ga sukimashita~I'm hungry.","みんなで食べましょう~minna de tabemashō~Let's all eat together.","料理を作ってくれてありがとう~ryōri o tsukutte kurete arigatō~Thank you for cooking."],
    "ごちそうさまでした":["とてもおいしかったです~totemo oishikatta desu~It was delicious.","お腹がいっぱいです~onaka ga ippai desu~I'm full.","料理をありがとう~ryōri o arigatō~Thank you for cooking.","また食べたいです~mata tabetai desu~I'd like to eat it again.","お茶もおいしかったです~ocha mo oishikatta desu~The tea was delicious too."],
    "おつかれさまでした":["明日も頑張りましょう~ashita mo ganbarimashō~Let's do our best tomorrow too.","今日は忙しかったですね~kyō wa isogashikatta desu ne~It was busy today, wasn't it?","ゆっくり休んでください~yukkuri yasunde kudasai~Please get some rest.","先に帰ります~saki ni kaerimasu~I'm going home first.","また月曜日に会いましょう~mata getsuyōbi ni aimashō~See you on Monday."],
    "はじめまして":["私はヤルダです~watashi wa Yaruda desu~I'm Jarda.","チェコから来ました~Cheko kara kimashita~I came from Czechia.","日本語を勉強しています~nihongo o benkyō shite imasu~I'm studying Japanese.","お会いできてうれしいです~oai dekite ureshii desu~I'm glad to meet you.","どうぞよろしくお願いします~dōzo yoroshiku onegaishimasu~It's a pleasure to meet you."],
    "どうぞよろしくお願いします":["これから一緒に勉強しましょう~korekara issho ni benkyō shimashō~Let's study together from now on.","今日から同じクラスですね~kyō kara onaji kurasu desu ne~We're in the same class from today.","私はチェコから来ました~watashi wa Cheko kara kimashita~I'm from Czechia.","これからお世話になります~korekara osewa ni narimasu~I look forward to working with you.","一緒に働けてうれしいです~issho ni hatarakete ureshii desu~I'm happy to work with you."]
  };
  const greetingsEn={"おはようございます":"Good morning.","こんにちは":"Hello.","こんばんは":"Good evening.","おやすみなさい":"Good night.","さようなら":"Goodbye.","また明日":"See you tomorrow.","すみません":"Excuse me.","はい、どうぞ":"Yes, of course.","行ってきます":"I'm off.","行ってらっしゃい":"Take care.","ただいま":"I'm home.","おかえりなさい":"Welcome home.","いただきます":"Let's eat.","ごちそうさまでした":"Thank you for the meal.","おつかれさまでした":"Thank you for your hard work.","はじめまして":"Nice to meet you.","どうぞよろしくお願いします":"I look forward to getting to know you."};
  if(dialogue[jp])return dialogue[jp].map(x=>{const [j,r,e]=x.split("~");const sentence=make("@|"+j+"~"+r+"~phrase",greetingsEn[jp]+" "+e);sentence.tokens[0]=[jp+"。",word.type,ro+"."];return sentence});
  if(has("おかげさまで"))return fill([["@|元気~genki~na|です","I'm well, thanks to you."],["@|仕事~shigoto|が|順調~junchō~na|です","Work is going well, thanks to you."],["@|試験~shiken|に|合格しました~gōkaku shimashita~suruverb","Thanks to you, I passed the exam."],["@|病気~byōki|が|治りました~naorimashita~verb","Thanks to you, I recovered."],["@|日本語~nihongo|が|少し~sukoshi~adv|話せます~hanasemasu~verb","Thanks to you, I can speak a little Japanese."]]);
  if(has("おめでとうございます ありがとうございます")){
    const m=jp==="おめでとうございます";
    return fill((m?[["ご結婚","gokekkon","Congratulations on your marriage!"],["ご卒業","gosotsugyō","Congratulations on your graduation!"],["お誕生日","otanjōbi","Happy birthday!"],["合格","gōkaku","Congratulations on passing!"],["優勝","yūshō","Congratulations on winning!"]]:[["お手伝い","otetsudai","Thank you for your help."],["ご連絡","gorenraku","Thank you for contacting me."],["プレゼント","purezento","Thank you for the gift."],["ご説明","gosetsumei","Thank you for explaining."],["ご協力","gokyōryoku","Thank you for your cooperation."]]).map(([j,r,e])=>[j+"~"+r+"|@",e]));
  }
  if(has("どこへも"))return fill([["今日~kyō~time|は|@|行きません~ikimasen~verb","I'm not going anywhere today."],["昨日~kinō~time|は|@|行きませんでした~ikimasen deshita~verb","I didn't go anywhere yesterday."],["週末~shūmatsu~time|は|@|出かけません~dekakemasen~verb","I'm not going anywhere this weekend."],["雨~ame|なので~nanode~phrase|@|行きません~ikimasen~verb","It's raining, so I'm not going anywhere."],["休み~yasumi|の日~no hi~time|は|@|行きたくないです~ikitakunai desu~verb","I don't want to go anywhere on my day off."]]);
  if(has("でも"))return fill([["日本語~nihongo|は|難しい~muzukashii~adj|です|@|面白い~omoshiroi~adj|です","Japanese is difficult, but interesting."],["この本~kono hon|は|高い~takai~adj|です|@|買いたいです~kaitai desu~verb","This book is expensive, but I want to buy it."],["今日は休みです~kyō wa yasumi desu~phrase|@|忙しいです~isogashii desu~phrase","I'm off today, but I'm busy."],["雨です~ame desu~phrase|@|散歩します~sanpo shimasu~suruverb","It's raining, but I'll take a walk."],["疲れました~tsukaremashita~verb|@|勉強します~benkyō shimasu~suruverb","I'm tired, but I'll study."]]);
  if(has("あと それと"))return fill([["パン~pan|を|ください~kudasai~verb|@|牛乳~gyūnyū|も|ください~kudasai~verb","Bread, please. And milk too, please."],["りんご~ringo|を|買います~kaimasu~verb|@|みかん~mikan|も|買います~kaimasu~verb","I'll buy apples, and mandarins too."],["お茶~ocha|を|お願いします~onegaishimasu~verb|@|水~mizu|も|お願いします~onegaishimasu~verb","Tea, please, and water too."],["本~hon|を|持っていきます~motte ikimasu~verb|@|ペン~pen|も|持っていきます~motte ikimasu~verb","I'll take a book and a pen too."],["そば~soba|を|注文します~chūmon shimasu~suruverb|@|天ぷら~tenpura|も|お願いします~onegaishimasu~verb","I'll order soba, and tempura too, please."]]);
  if(has("名前 お名前 氏名 ニックネーム")){
    const m={"名前":"name","お名前":"name","氏名":"full name","ニックネーム":"nickname"}[jp];
    return fill([["@|を|書いてください~kaite kudasai~verb","Please write your $."],["@|を|教えてください~oshiete kudasai~verb","Please tell me your $."],["@|は|何~nan|ですか","What is your $?"],["ここ~koko|に|@|を|書きます~kakimasu~verb","Write your $ here."],["@|を|もう一度~mō ichido~adv|お願いします~onegaishimasu~verb","Your $ again, please."]],m);
  }
  if(has("国 お国 ご出身 出身 どちら")){
    const patterns=jp==="どちら"?[["@|へ|行きます~ikimasu~verb|か","Where are you going?"],["駅~eki|は|@|ですか","Which way is the station?"],["@|が|好き~suki~na|ですか","Which do you like?"],["@|から|来ました~kimashita~verb|か","Where did you come from?"],["@|に|住んでいます~sunde imasu~verb|か","Where do you live?"]]:
      has("出身 ご出身")?[["@|は|どちら~dochira|ですか","Where are you from?"],["@|は|日本~nihon|ですか","Are you from Japan?"],["@|を|教えてください~oshiete kudasai~verb","Please tell me where you're from."],["@|は|東京~tōkyō|ですか","Are you from Tokyo?"],["@|は|どこ~doko|ですか","Where is your hometown?"]]:[["@|は|どちら~dochira|ですか","Which country are you from?"],["@|は|日本~nihon|ですか","Is your country Japan?"],["@|の|名前~namae|は|何~nan|ですか","What is the name of your country?"],["@|では~de wa~part|何語~nanigo|を|話します~hanashimasu~verb|か","What language is spoken in your country?"],["@|へ|帰ります~kaerimasu~verb|か","Are you going back to your country?"]];
    return fill(patterns);
  }
  const questions={
    "何曜日":[["試験~shiken|は|@|ですか","What day of the week is the exam?"],["休み~yasumi|は|@|ですか","What day of the week is your day off?"],["誕生日~tanjōbi|は|@|ですか","What day of the week is your birthday?"],["@|に|会います~aimasu~verb|か","What day of the week will we meet?"],["@|に|買い物します~kaimono shimasu~suruverb|か","What day of the week do you shop?"]],
    "いつ":[["@|来ます~kimasu~verb|か","When are you coming?"],["@|日本~nihon|へ|行きます~ikimasu~verb|か","When will you go to Japan?"],["試験~shiken|は|@|ですか","When is the exam?"],["@|帰ります~kaerimasu~verb|か","When will you go home?"],["@|会います~aimasu~verb|か","When will we meet?"]],
    "何時":[["@|に|起きます~okimasu~verb|か","What time do you get up?"],["@|に|家~ie|へ|帰ります~kaerimasu~verb|か","What time will you go home?"],["授業~jugyō|は|@|から|ですか","What time does class start?"],["@|に|昼ご飯~hirugohan|を|食べます~tabemasu~verb|か","What time do you eat lunch?"],["@|に|会います~aimasu~verb|か","What time shall we meet?"]],
    "何人":[["家族~kazoku|は|@|ですか","How many people are in your family?"],["教室~kyōshitsu|に|@|います~imasu~verb|か","How many people are in the classroom?"],["@|で|来ます~kimasu~verb|か","How many people will be coming?"],["学生~gakusei|が|@|います~imasu~verb|か","How many students are there?"],["予約~yoyaku|は|@|ですか","How many people is the reservation for?"]],
    "何月":[["誕生日~tanjōbi|は|@|ですか","What month is your birthday?"],["@|に|日本~nihon|へ|行きます~ikimasu~verb|か","What month will you go to Japan?"],["夏休み~natsuyasumi|は|@|から|ですか","What month does summer vacation begin?"],["@|に|旅行します~ryokō shimasu~suruverb|か","What month will you travel?"],["@|に|入学しました~nyūgaku shimashita~suruverb|か","What month did you start school?"]],
    "何日":[["試験~shiken|は|@|ですか","What day of the month is the exam?"],["誕生日~tanjōbi|は|@|ですか","What day of the month is your birthday?"],["@|に|帰ります~kaerimasu~verb|か","What date will you go home?"],["会議~kaigi|は|@|ですか","What date is the meeting?"],["@|に|会います~aimasu~verb|か","What date will we meet?"]],
    "何年":[["@|に|日本~nihon|へ|来ました~kimashita~verb|か","What year did you come to Japan?"],["@|に|卒業しました~sotsugyō shimashita~suruverb|か","What year did you graduate?"],["@|日本語~nihongo|を|勉強しています~benkyō shite imasu~suruverb|か","How many years have you studied Japanese?"],["@|に|生まれました~umaremashita~verb|か","What year were you born?"],["@|に|結婚しました~kekkon shimashita~suruverb|か","What year did you get married?"]],
    "何語":[["@|を|話します~hanashimasu~verb|か","What language do you speak?"],["@|を|勉強しています~benkyō shite imasu~suruverb|か","What language are you studying?"],["これは~kore wa~phrase|@|ですか","What language is this?"],["@|で|書きました~kakimashita~verb|か","What language did you write in?"],["@|が|分かります~wakarimasu~verb|か","What language do you understand?"]]
  };
  if(questions[jp])return fill(questions[jp]);
  if(has("何歳 おいくつ"))return fill([["お子さん~okosan|は|@|ですか","How old is your child?"],["お父さん~otōsan|は|@|ですか","How old is your father?"],["お母さん~okāsan|は|@|ですか","How old is your mother?"],["お兄さん~onīsan|は|@|ですか","How old is your older brother?"],["お孫さん~omagosan|は|@|ですか","How old is your grandchild?"]]);
  if(jp==="円")return fill([["この本~kono hon|は|500~gohyaku~time|@|です","This book is 500 yen."],["水~mizu|は|100~hyaku~time|@|です","The water is 100 yen."],["切符~kippu|は|300~sanbyaku~time|@|です","The ticket is 300 yen."],["お釣り~otsuri|は|200~nihyaku~time|@|です","Your change is 200 yen."],["昼ご飯~hirugohan|は|800~happyaku~time|@|でした","Lunch was 800 yen."]]);
  if(jp==="歳")return fill([["娘~musume|は|5~go~time|@|です","My daughter is five years old."],["弟~otōto|は|22~ni-jū ni~time|@|です","My younger brother is 22 years old."],["母~haha|は|65~roku-jū go~time|@|です","My mother is 65 years old."],["今年~kotoshi~time|35~san-jū go~time|@|に|なります~narimasu~verb","I'll turn 35 this year."],["息子~musuko|は|7~nana~time|@|です","My son is seven years old."]]);
  if(has("か月 年"))return fill([["日本~nihon|に|3~san~time|@|住んでいます~sunde imasu~verb","I've lived in Japan for three "+(jp==="年"?"years.":"months.")],["日本語~nihongo|を|6~roku~time|@|勉強しています~benkyō shite imasu~suruverb","I've studied Japanese for six "+(jp==="年"?"years.":"months.")],["2~ni~time|@|前~mae~time|に|日本~nihon|へ|来ました~kimashita~verb","I came to Japan two "+(jp==="年"?"years":"months")+" ago."],["4~yon~time|@|後~go~time|に|帰ります~kaerimasu~verb","I'll return in four "+(jp==="年"?"years.":"months.")],["この会社~kono kaisha|で|5~go~time|@|働いています~hataraite imasu~verb","I've worked at this company for five "+(jp==="年"?"years.":"months.")]]);
  if(has("誕生日 ひな祭り こどもの日 クリスマス 大晦日 元日 元旦")){
    const m={"誕生日":"your birthday","ひな祭り":"Hinamatsuri","こどもの日":"Children's Day","クリスマス":"Christmas","大晦日":"New Year's Eve","元日":"New Year's Day","元旦":"New Year's morning"}[jp];
    return fill([["@|は|いつ~itsu~time|ですか","When is $?"],["@|に|家族~kazoku|と|会います~aimasu~verb","I'll see my family on $."],["@|に|何~nani|を|します~shimasu~verb|か","What will you do on $?"],["@|に|写真~shashin|を|撮ります~torimasu~verb","I'll take photos on $."],["@|は|家~ie|で|過ごします~sugoshimasu~verb","I'll spend $ at home."]],m);
  }
  const actions={"質問":"ask a question","料理":"cook","食事":"have a meal","買い物":"go shopping","ジョギング":"go jogging","自己紹介":"introduce myself","習字":"practice calligraphy"};
  if(actions[jp]){
    const m=actions[jp];
    return fill([["今日~kyō~time|@|を|します~shimasu~verb","I'll $ today."],["これから~korekara~time|@|を|します~shimasu~verb","I'm going to $ now."],["明日~ashita~time|@|を|します~shimasu~verb","I'll $ tomorrow."],[
      jp==="自己紹介"?"クラス~kurasu|で|@|を|しました~shimashita~verb":"友達~tomodachi|と|@|を|します~shimasu~verb",jp==="自己紹介"?"I introduced myself in class.":"I'll $ with a friend."],["@|を|したいです~shitai desu~verb","I want to $."]],m);
  }
  if(has("猫 犬 鯉 象")){
    const m={"猫":"cats","犬":"dogs","鯉":"carp","象":"elephants"}[jp],place={"猫":"家~ie","犬":"公園~kōen","鯉":"池~ike","象":"動物園~dōbutsuen"}[jp],p={"猫":"at home","犬":"in the park","鯉":"in the pond","象":"at the zoo"}[jp];
    return fill([["@|が|好き~suki~na|です","I like $."],[place+"|に|@|が|います~imasu~verb","There are $ "+p+"."],["昨日~kinō~time|@|を|見ました~mimashita~verb","I saw $ yesterday."],["@|の|絵~e|を|描きます~kakimasu~verb","I'll draw a picture of $."],["@|の|写真~shashin|を|撮りました~torimashita~verb","I took photos of $."]],m);
  }
  if(has("テレビ ドラマ 映画 本 漫画 音楽 ラジオ シンフォニー")){
    const m={"テレビ":"TV","ドラマ":"TV dramas","映画":"movies","本":"books","漫画":"manga","音楽":"music","ラジオ":"the radio","シンフォニー":"symphonies"}[jp],v=has("本 漫画")?["読みます","yomimasu","読みました","yomimashita","read","read"]:has("音楽 ラジオ シンフォニー")?["聞きます","kikimasu","聞きました","kikimashita","listen to","listened to"]:["見ます","mimasu","見ました","mimashita","watch","watched"];
    return fill([["毎日~mainichi~time|@|を|"+v[0]+"~"+v[1]+"~verb","I "+v[4]+" $ every day."],["昨日~kinō~time|@|を|"+v[2]+"~"+v[3]+"~verb","I "+v[5]+" $ yesterday."],["週末~shūmatsu~time|に|@|を|"+v[0]+"~"+v[1]+"~verb","I'll "+v[4]+" $ this weekend."],["@|が|好き~suki~na|です","I like $."],["家~ie|で|@|を|"+v[0]+"~"+v[1]+"~verb","I "+v[4]+" $ at home."]],m);
  }
  if(has("晴れ 曇り 雨 雪")){
    const w={"晴れ":"sunny","曇り":"cloudy","雨":"rainy","雪":"snowy"}[jp];
    return fill([["今日は~kyō wa~phrase|@|です","It is $ today."],["昨日~kinō~time|は|@|でした","It was $ yesterday."],["明日~ashita~time|は|@|ですか","Will it be $ tomorrow?"],["@|の|日~hi~time|は|家~ie|で|本~hon|を|読みます~yomimasu~verb","On $ days, I read books at home."],["天気予報~tenki yohō|では~de wa~part|明日~ashita~time|は|@|です","According to the forecast, it will be $ tomorrow."]],w);
  }
  if(has("天気 天気予報")){
    const m=jp==="天気"?"weather":"weather forecast";
    return fill([["今日~kyō~time|の|@|を|確認します~kakunin shimasu~suruverb","I'll check today's $."],["明日~ashita~time|の|@|は|どう~dō~adv|ですか","How is tomorrow's $?"],["@|を|見てから~mite kara~verb|出かけます~dekakemasu~verb","I'll check the $ before going out."],["スマホ~sumaho|で|@|を|調べます~shirabemasu~verb","I look up the $ on my phone."],["毎朝~maiasa~time|@|を|チェックします~chekku shimasu~suruverb","I check the $ every morning."]],m);
  }
  if(has("あんまり 全然 少し すごく とても ちょっと まだ もう")){
    const negative=has("あんまり 全然");
    const degree={"あんまり":"not very much","全然":"not at all","少し":"a little","すごく":"really","とても":"very","ちょっと":"a little"}[jp];
    if(negative)return fill([["日本語~nihongo|が|@|分かりません~wakarimasen~verb",jp==="全然"?"I don't understand Japanese at all.":"I don't understand much Japanese."],["@|食べません~tabemasen~verb","I don't eat "+(jp==="全然"?"at all.":"much.")],["@|好き~suki~na|じゃありません~ja arimasen~end","I don't like it "+(jp==="全然"?"at all.":"very much.")],["@|眠れませんでした~nemuremasen deshita~verb","I couldn't sleep "+(jp==="全然"?"at all.":"much.")],["@|寒くないです~samukunai desu~adj",jp==="全然"?"It's not cold at all.":"It's not very cold."]]);
    if(has("まだ もう")){
      const already=jp==="もう";
      return [["朝ご飯~asagohan|を","食べました","tabemashita","食べていません","tabete imasen","eaten breakfast"],["宿題~shukudai|を","終えました","oemashita","終えていません","oete imasen","finished my homework"],["本~hon|を","読みました","yomimashita","読んでいません","yonde imasen","read the book"],["メール~mēru|を","送りました","okurimashita","送っていません","okutte imasen","sent the email"],["映画~eiga|を","見ました","mimashita","見ていません","mite imasen","seen the movie"]].map(([p,v,r,n,nr,en])=>make("@|"+p+"|"+(already?v:n)+"~"+(already?r:nr)+"~verb","I "+(already?"have already ":"haven't yet ")+en+"."));
    }
    return fill([["この料理~kono ryōri|は|@|辛い~karai~adj|です","This dish is "+degree+" spicy."],["今日~kyō~time|は|@|寒い~samui~adj|です","It is "+degree+" cold today."],["この本~kono hon|は|@|難しい~muzukashii~adj|です","This book is "+degree+" difficult."],["この部屋~kono heya|は|@|暑い~atsui~adj|です","This room is "+degree+" hot."],["今~ima~time|は|@|忙しい~isogashii~adj|です","I'm "+degree+" busy right now."]]);
  }
  if(has("いらっしゃる 住んでいます 勉強しています おっしゃる いたす いる")){
    if(word.polite){target[0]=word.polite;target[2]=word.romaji;}
    const v={
      "いらっしゃる":[["先生~sensei|は|学校~gakkō|に|@","The teacher is at school."],["田中さん~Tanaka-san|は|明日~ashita~time|@","Mr. Tanaka is coming tomorrow."],["社長~shachō|は|事務所~jimusho|に|@|か","Is the company president in the office?"],["お客様~okyakusama|が|@","A customer is here."],["先生~sensei|は|何時~nanji~time|に|@|か","What time will the teacher arrive?"]],
      "住んでいます":[["守谷~Moriya|に|@","I live in Moriya."],["東京~Tōkyō|に|@","I live in Tokyo."],["家族~kazoku|と|@","I live with my family."],["駅~eki|の|近く~chikaku|に|@","I live near the station."],["日本~Nihon|に|一年~ichinen~time|@","I have lived in Japan for a year."]],
      "勉強しています":[["毎日~mainichi~time|日本語~nihongo|を|@","I study Japanese every day."],["学校~gakkō|で|英語~eigo|を|@","I'm studying English at school."],["図書館~toshokan|で|@","I'm studying at the library."],["友達~tomodachi|と|漢字~kanji|を|@","I'm studying kanji with a friend."],["今~ima~time|試験~shiken|の|ために~tame ni~phrase|@","I'm studying for an exam now."]],
      "おっしゃる":[["先生~sensei|は|何~nan|と|@|か","What does the teacher say?"],["お名前~onamae|は|何~nan|と|@|か","What is your name?"],["社長~shachō|は|大丈夫~daijōbu~na|だ~da~end|と|@","The president says it's okay."],["先生~sensei|は|明日~ashita~time|と|@","The teacher says tomorrow."],["田中さん~Tanaka-san|は|行く~iku~verb|と|@","Mr. Tanaka says he will go."]],
      "いたす":[["私~watashi|が|ご案内~go-annai|を|@","I will show you the way."],["明日~ashita~time|ご連絡~gorenraku|を|@","I will contact you tomorrow."],["確認~kakunin|を|@","I will check."],["ご説明~gosetsumei|を|@","I will explain."],["後ほど~nochihodo~time|お電話~odenwa|を|@","I will call you later."]],
      "いる":[["家~ie|に|猫~neko|が|@","There is a cat at home."],["教室~kyōshitsu|に|学生~gakusei|が|@","There are students in the classroom."],["公園~kōen|に|子供~kodomo|が|@","There are children in the park."],["駅~eki|に|友達~tomodachi|が|@","My friend is at the station."],["家~ie|に|犬~inu|が|@","There is a dog at home."]]
    };
    return fill(v[jp]);
  }

  const special={
    "病気":[["@|で|会社~kaisha|を|休みました~yasumimashita~verb","I missed work because of illness."],["@|の|ために~tame ni~phrase|病院~byōin|へ|行きました~ikimashita~verb","I went to the hospital because of an illness."],["@|が|治りました~naorimashita~verb","I recovered from my illness."],["友達~tomodachi|は|@|です","My friend is ill."],["@|にならないように~ni naranai yō ni~phrase|手~te|を|洗います~araimasu~verb","I wash my hands to avoid getting sick."]],
    "場所":[["この~kono~phrase|@|は|静か~shizuka~na|です","This place is quiet."],["待ち合わせ~machiawase|の|@|を|教えてください~oshiete kudasai~verb","Please tell me where we're meeting."],["いい~ii~adj|@|を|見つけました~mitsukemashita~verb","I found a nice place."],["@|は|駅~eki|の|近く~chikaku|です","The location is near the station."],["別の~betsu no~phrase|@|へ|行きましょう~ikimashō~verb","Let's go somewhere else."]],
    "ビル":[["この~kono~phrase|@|は|高い~takai~adj|です","This building is tall."],["あの~ano~phrase|@|に|会社~kaisha|が|あります~arimasu~verb","There is a company in that building."],["駅~eki|の|前~mae|に|@|が|あります~arimasu~verb","There is a building in front of the station."],["新しい~atarashii~adj|@|で|働きます~hatarakimasu~verb","I work in a new building."],["あの~ano~phrase|@|は|何階~nankai~time|ですか","How many floors does that building have?"]],
    "電話":[["友達~tomodachi|に|@|を|します~shimasu~verb","I'll call my friend."],["明日~ashita~time|@|を|ください~kudasai~verb","Please give me a call tomorrow."],["会社~kaisha|から|@|が|ありました~arimashita~verb","I got a call from work."],["今~ima~time|は|@|に|出られません~deraremasen~verb","I can't answer the phone right now."],["@|で|母~haha|と|話しました~hanashimashita~verb","I talked to my mother on the phone."]],
    "味":[["この料理~kono ryōri|の|@|が|好き~suki~na|です","I like the flavor of this dish."],["このスープ~kono sūpu|の|@|は|どう~dō~adv|ですか","How does this soup taste?"],["@|が|少し~sukoshi~adv|違います~chigaimasu~verb","The flavor is a little different."],["初めて~hajimete~adv|の|@|です","It's a flavor I've never tried before."],["このお茶~kono ocha|は|いい~ii~adj|@|が|します~shimasu~verb","This tea has a nice flavor."]],
    "口":[["@|を|開けてください~akete kudasai~verb","Please open your mouth."],["@|を|閉じてください~tojite kudasai~verb","Please close your mouth."],["食べ物~tabemono|を|@|に|入れます~iremasu~verb","I put food into my mouth."],["子供~kodomo|の|@|を|拭きます~fukimasu~verb","I wipe the child's mouth."],["@|が|乾いています~kawaite imasu~verb","My mouth is dry."]],
    "町":[["この~kono~phrase|@|は|静か~shizuka~na|です","This town is quiet."],["新しい~atarashii~adj|@|に|引っ越しました~hikkoshimashita~verb","I moved to a new town."],["@|の|中心~chūshin|へ|行きます~ikimasu~verb","I'll go to the town center."],["あの~ano~phrase|@|は|にぎやか~nigiyaka~na|です","That town is lively."],["この~kono~phrase|@|に|住んでいます~sunde imasu~verb","I live in this town."]],
    "初詣":[["家族~kazoku|と|@|に|行きます~ikimasu~verb","I'll go on a New Year's shrine visit with my family."],["今年~kotoshi~time|も|@|に|行きました~ikimashita~verb","I went on a New Year's shrine visit again this year."],["元日~ganjitsu~time|に|@|に|行きます~ikimasu~verb","I'll visit a shrine on New Year's Day."],["@|は|どこ~doko|へ|行きます~ikimasu~verb|か","Where will you go for your first shrine visit?"],["友達~tomodachi|と|@|の|写真~shashin|を|撮りました~torimashita~verb","I took photos of the New Year's shrine visit with a friend."]],
    "こいのぼり":[["庭~niwa|に|@|が|あります~arimasu~verb","There are carp streamers in the garden."],["子供~kodomo|と|@|を|作ります~tsukurimasu~verb","I make carp streamers with the children."],["公園~kōen|で|@|を|見ました~mimashita~verb","I saw carp streamers in the park."],["五月~gogatsu~time|に|@|を|飾ります~kazarimasu~verb","We put up carp streamers in May."],["@|が|風~kaze|で|泳いでいます~oyoide imasu~verb","The carp streamers are swimming in the wind."]],
    "青":[["このシャツ~kono shatsu|の|色~iro|は|@|です","This shirt is blue."],["@|が|好き~suki~na|です","I like blue."],["空~sora|の|色~iro|は|@|です","The color of the sky is blue."],["赤~aka|より~yori~part|@|が|好き~suki~na|です","I prefer blue to red."],["このペン~kono pen|は|@|です","This pen is blue."]],
    "空気":[["山~yama|の|@|は|きれい~kirei~na|です","The air in the mountains is clean."],["外~soto|の|@|は|冷たい~tsumetai~adj|です","The air outside is cold."],["新鮮な~shinsen na~na|@|を|吸います~suimasu~verb","I breathe fresh air."],["部屋~heya|の|@|を|入れ替えます~irekaemasu~verb","I air out the room."],["朝~asa~time|の|@|は|気持ちいい~kimochi ii~adj|です","The morning air feels good."]],
    "私":[["@|は|チェコ人~cheko-jin|です","I'm Czech."],["@|は|日本~nihon|に|住んでいます~sunde imasu~verb","I live in Japan."],["@|は|日本語~nihongo|を|勉強します~benkyō shimasu~suruverb","I study Japanese."],["@|の|名前~namae|は|ヤルダ~Yaruda|です","My name is Jarda."],["@|は|コーヒー~kōhī|が|好き~suki~na|です","I like coffee."]],
    "足":[["@|が|痛い~itai~adj|です","My leg hurts."],["毎日~mainichi~time|@|を|洗います~araimasu~verb","I wash my feet every day."],["右~migi|の|@|を|上げてください~agete kudasai~verb","Please raise your right leg."],["この靴~kono kutsu|は|@|に|合います~aimasu~verb","These shoes fit my feet."],["長く~nagaku~adv|歩いて~aruite~verb|@|が|疲れました~tsukaremashita~verb","My legs got tired from walking a long way."]],
    "エッセー":[["日本語~nihongo|で|@|を|書きます~kakimasu~verb","I write an essay in Japanese."],["先生~sensei|に|@|を|出しました~dashimashita~verb","I submitted an essay to my teacher."],["短い~mijikai~adj|@|を|読みました~yomimashita~verb","I read a short essay."],["家族~kazoku|について~ni tsuite~phrase|@|を|書きます~kakimasu~verb","I'll write an essay about my family."],["この~kono~phrase|@|は|面白い~omoshiroi~adj|です","This essay is interesting."]],
    "月":[["夜~yoru~time|に|@|を|見ます~mimasu~verb","I look at the moon at night."],["今夜~konya~time|の|@|は|きれい~kirei~na|です","The moon is beautiful tonight."],["@|が|空~sora|に|見えます~miemasu~verb","I can see the moon in the sky."],["@|の|写真~shashin|を|撮りました~torimashita~verb","I took a photo of the moon."],["雲~kumo|で|@|が|隠れています~kakurete imasu~verb","The moon is hidden by clouds."]],
    "紙幣":[["財布~saifu|に|@|が|あります~arimasu~verb","There are banknotes in my wallet."],["古い~furui~adj|@|を|見つけました~mitsukemashita~verb","I found an old banknote."],["銀行~ginkō|で|@|を|両替します~ryōgae shimasu~suruverb","I exchange banknotes at the bank."],["この~kono~phrase|@|は|千円~sen-en|です","This banknote is worth 1,000 yen."],["@|を|財布~saifu|に|入れます~iremasu~verb","I put the banknotes in my wallet."]],
    "台風":[["明日~ashita~time|@|が|来ます~kimasu~verb","A typhoon is coming tomorrow."],["@|で|電車~densha|が|止まりました~tomarimashita~verb","The train stopped because of the typhoon."],["@|の|ニュース~nyūsu|を|見ました~mimashita~verb","I watched the typhoon news."],["@|が|近づいています~chikazuite imasu~verb","A typhoon is approaching."],["@|の|後~ato~time|で|庭~niwa|を|掃除します~sōji shimasu~suruverb","I'll clean the garden after the typhoon."]],
    "ほっぺ":[["子供~kodomo|の|@|は|赤い~akai~adj|です","The child's cheeks are red."],["@|が|冷たい~tsumetai~adj|です","My cheeks are cold."],["赤ちゃん~akachan|の|@|は|柔らかい~yawarakai~adj|です","The baby's cheeks are soft."],["@|に|ご飯~gohan|が|ついています~tsuite imasu~verb","There's rice stuck to your cheek."],["子供~kodomo|の|@|を|拭きます~fukimasu~verb","I wipe the child's cheek."]],
    "格好":[["その~sono~phrase|@|は|かっこいい~kakkoii~adj|です","That outfit looks cool."],["変な~hen na~na|@|を|しています~shite imasu~verb","They're dressed strangely."],["今日は~kyō wa~phrase|楽な~raku na~na|@|を|します~shimasu~verb","I'll dress comfortably today."],["仕事~shigoto|に|ふさわしい~fusawashii~adj|@|です","That is appropriate attire for work."],["どんな~donna~phrase|@|で|行きます~ikimasu~verb|か","What will you wear when you go?"]],
    "ユネスコ":[["@|は|国際機関~kokusai kikan|です","UNESCO is an international organization."],["@|について~ni tsuite~phrase|勉強します~benkyō shimasu~suruverb","I study about UNESCO."],["@|の|活動~katsudō|を|調べました~shirabemashita~verb","I researched UNESCO's activities."],["@|の|本部~honbu|は|パリ~Pari|に|あります~arimasu~verb","UNESCO's headquarters are in Paris."],["@|は|文化~bunka|を|守ります~mamorimasu~verb","UNESCO protects culture."]],
    "入院":[["父~chichi|は|昨日~kinō~time|@|しました~shimashita~verb","My father was admitted to hospital yesterday."],["母~haha|は|一週間~isshūkan~time|@|しました~shimashita~verb","My mother was hospitalized for a week."],["医者~isha|に|@|を|勧められました~susumeraremashita~verb","The doctor recommended hospitalization."],["@|は|必要~hitsuyō~na|ですか","Is hospitalization necessary?"],["友達~tomodachi|が|@|しています~shite imasu~verb","My friend is in hospital."]],
    "季節":[["好きな~suki na~na|@|は|春~haru|です","My favorite season is spring."],["日本~nihon|の|@|は|四つ~yottsu~time|です","Japan has four seasons."],["どの~dono~phrase|@|が|好き~suki~na|ですか","Which season do you like?"],["@|によって~ni yotte~phrase|天気~tenki|が|変わります~kawarimasu~verb","The weather changes depending on the season."],["暖かい~atatakai~adj|@|が|好き~suki~na|です","I like the warm seasons."]],
    "四季":[["日本~nihon|には~ni wa~part|@|が|あります~arimasu~verb","Japan has four seasons."],["日本~nihon|の|@|は|美しい~utsukushii~adj|です","Japan's four seasons are beautiful."],["@|について~ni tsuite~phrase|勉強します~benkyō shimasu~suruverb","I study the four seasons."],["@|の|変化~henka|を|楽しみます~tanoshimimasu~verb","I enjoy the changing seasons."],["@|の|写真~shashin|を|撮ります~torimasu~verb","I take photos of the four seasons."]],
    "こちら":[["@|へ|どうぞ~dōzo~phrase","This way, please."],["@|が|田中さん~Tanaka-san|です","This is Mr. Tanaka."],["@|に|座ってください~suwatte kudasai~verb","Please sit here."],["@|は|受付~uketsuke|です","This is the reception desk."],["@|の|席~seki|へ|どうぞ~dōzo~phrase","Please come to this seat."]],
    "文字":[["この~kono~phrase|@|を|読めます~yomemasu~verb|か","Can you read this character?"],["大きな~ōkina~phrase|@|で|書いてください~kaite kudasai~verb","Please write in large characters."],["日本語~nihongo|の|@|を|練習します~renshū shimasu~suruverb","I practice Japanese characters."],["この~kono~phrase|@|は|何~nan|ですか","What character is this?"],["小さな~chiisana~phrase|@|が|見えません~miemasen~verb","I can't see the small letters."]],
    "休み":[["土日~donichi~time|は|@|です","I'm off on the weekend."],["明日~ashita~time|は|@|ですか","Are you off tomorrow?"],["@|の|日~hi~time|は|映画~eiga|を|見ます~mimasu~verb","I watch movies on my days off."],["来週~raishū~time|@|を|取ります~torimasu~verb","I'll take time off next week."],["今日~kyō~time|は|会社~kaisha|が|@|です","The company is closed today."]],
    "風":[["今日~kyō~time|は|@|が|強い~tsuyoi~adj|です","The wind is strong today."],["冷たい~tsumetai~adj|@|が|吹いています~fuite imasu~verb","A cold wind is blowing."],["@|で|木~ki|が|揺れています~yurete imasu~verb","The trees are swaying in the wind."],["@|が|弱くなりました~yowaku narimashita~verb","The wind has died down."],["窓~mado|から|@|が|入ります~hairimasu~verb","The breeze comes in through the window."]],
    "雷":[["昨夜~sakuya~time|@|が|鳴りました~narimashita~verb","There was thunder last night."],["@|の|音~oto|が|聞こえます~kikoemasu~verb","I can hear thunder."],["子供~kodomo|は|@|が|怖い~kowai~adj|です","My child is afraid of thunder."],["@|が|鳴っているので~natte iru node~phrase|家~ie|に|います~imasu~verb","I am staying home because of thunder."],["遠く~tōku|で|@|が|鳴っています~natte imasu~verb","Thunder is rumbling in the distance."]],
    "形":[["この箱~kono hako|の|@|は|四角~shikaku|です","This box is square in shape."],["この~kono~phrase|@|が|好き~suki~na|です","I like this shape."],["違う~chigau~verb|@|を|選びます~erabimasu~verb","I'll choose a different shape."],["丸い~marui~adj|@|に|します~shimasu~verb","I'll make it round."],["動詞~dōshi|の|@|を|変えます~kaemasu~verb","I change the form of the verb."]],
    "菊":[["庭~niwa|に|@|が|咲いています~saite imasu~verb","Chrysanthemums are blooming in the garden."],["花屋~hanaya|で|@|を|買いました~kaimashita~verb","I bought chrysanthemums at the flower shop."],["秋~aki~time|に|@|が|咲きます~sakimasu~verb","Chrysanthemums bloom in autumn."],["黄色い~kiiroi~adj|@|は|きれい~kirei~na|です","Yellow chrysanthemums are beautiful."],["@|の|写真~shashin|を|撮りました~torimashita~verb","I took photos of chrysanthemums."]],
    "恋":[["彼女~kanojo|は|@|を|しています~shite imasu~verb","She is in love."],["@|の|話~hanashi|を|聞きました~kikimashita~verb","I heard a story about love."],["初めての~hajimete no~phrase|@|を|覚えています~oboete imasu~verb","I remember my first love."],["@|について~ni tsuite~phrase|の|映画~eiga|を|見ました~mimashita~verb","I watched a movie about love."],["彼~kare|は|@|に|落ちました~ochimashita~verb","He fell in love."]],
    "語彙":[["毎日~mainichi~time|@|を|増やします~fuyashimasu~verb","I build my vocabulary every day."],["日本語~nihongo|の|@|を|勉強します~benkyō shimasu~suruverb","I study Japanese vocabulary."],["@|の|テスト~tesuto|があります~ga arimasu~verb","There is a vocabulary test."],["新しい~atarashii~adj|@|を|覚えます~oboemasu~verb","I memorize new vocabulary."],["本~hon|を|読んで~yonde~verb|@|を|増やします~fuyashimasu~verb","I expand my vocabulary by reading books."]],
    "レール":[["電車~densha|は|@|の|上~ue|を|走ります~hashirimasu~verb","Trains run on rails."],["@|の|近く~chikaku|は|危ない~abunai~adj|です","It is dangerous near the rails."],["新しい~atarashii~adj|@|を|取り付けます~toritsukemasu~verb","We install new rails."],["電車~densha|の|@|を|写真~shashin|に|撮りました~torimashita~verb","I photographed the train rails."],["@|が|二本~nihon~time|あります~arimasu~verb","There are two rails."]],
    "三角":[["この紙~kono kami|を|@|に|折ります~orimasu~verb","I fold this paper into a triangle."],["@|の|絵~e|を|描きます~kakimasu~verb","I'll draw a triangle."],["この標識~kono hyōshiki|は|@|です","This sign is triangular."],["@|の|おにぎり~onigiri|を|食べます~tabemasu~verb","I eat a triangular rice ball."],["紙~kami|を|@|に|切ります~kirimasu~verb","I cut the paper into a triangle."]]
  };
  if(special[jp])return fill(special[jp]);
  return [];
}
// Learn from the course's vocabulary, conjugations and original sentences first.
let exampleCourseSource=null,exampleCourseWords=null;
function courseExampleVocabulary(){
  if(exampleCourseSource===lessons&&exampleCourseWords)return exampleCourseWords;
  const known=new Set();
  const add=value=>{const v=exampleSpelling(String(value||"")).trim();if(v)known.add(v)};
  for(const word of entries("words",lessons)){
    for(const value of [word.jp,word.polite,word.kana])for(const part of dictionaryHead(value).split(/[／/]/))add(part);
    for(const form of wordForms(word))for(const value of [form.jp,form.plainJp])add(value);
  }
  for(const l of lessons){
    const sentences=[...l.sentences,...(l.questionsAndAnswers||[]).flatMap(q=>[q.question,q.answer]),...(l.exercises||[]).map(e=>e.answer)];
    for(const sentence of sentences)for(const t of sentence?.tokens||[])add(t[0]);
  }
  exampleCourseSource=lessons;exampleCourseWords=known;return known;
}
function exampleCourseKnown(jp,known){
  const text=exampleSpelling(jp);
  if(!text||known.has(text))return true;
  // Common noun phrases made of taught words (kono hon, watashi no hon).
  for(const prefix of ["この","その","あの"]){
    if(text.startsWith(prefix)&&known.has(prefix)&&known.has(text.slice(prefix.length)))return true;
  }
  const parts=text.split("の");
  return parts.length>1&&parts.every(p=>p&&known.has(p));
}
function exampleDifficulty(entry){
  const known=courseExampleVocabulary(),tokens=entry.sentence.tokens;
  const unknown=tokens.filter(([jp,type],i)=>!entry.matches.has(i)&&!["part","end","punct"].includes(type)&&!exampleCourseKnown(jp,known)).length;
  return {unknown,length:tokens.length,characters:sentenceText(entry.sentence).length};
}
function simpleExamples(entries,limit=5){
  return entries.map((entry,index)=>({entry,index,...exampleDifficulty(entry)}))
    .sort((a,b)=>a.unknown-b.unknown||(a.length-Number(Boolean(a.entry.lesson)))-(b.length-Number(Boolean(b.entry.lesson)))||Number(!a.entry.lesson)-Number(!b.entry.lesson)||a.characters-b.characters||a.index-b.index)
    .slice(0,limit).map(x=>x.entry);
}
function vocabularyExamples(word,form=null){
  if(form){const refined=humbleSayExamples(word,form);if(refined.length)return refined}
  const spellings=form?new Set([form.jp]):wordExampleSpellings(word);
  const headwords=new Set([form?.jp||word.polite||word.jp]
    .flatMap(value=>dictionaryHead(value).split(/[／/]/)).map(exampleSpelling).filter(Boolean));
  const limit=5;
  const order=[...lessons].sort((a,b)=>Number(b.id===word.lesson)-Number(a.id===word.lesson));
  const result=[],variants=[],seen=new Set();
  for(const lesson of (!form&&casualFamilyGlosses[dictionaryHead(word.jp)]?[]:order)){
    for(const sentence of lesson.sentences){
      const key=sentenceText(sentence).replace(/[。！？、!?.,]/g,"");
      if(seen.has(key)||(form?.casual&&!exampleSpelling(sentenceText(sentence)).endsWith(form.jp)))continue;
      const matches=exampleMatches(sentence.tokens,spellings);
      if(!contextualExample(sentence,matches))continue;
      seen.add(key);
      const entry={sentence,matches,lesson:lesson.id};
      if(exampleMatches(sentence.tokens,headwords).size)result.push(entry);
      else variants.push(entry);
    }
  }
  const adjectiveExamples=adjectiveContextExamples(word,form);
  const practice=!form&&casualFamilyGlosses[dictionaryHead(word.jp)]?additionalVocabularyExamples(word):adjectiveExamples.length?adjectiveExamples:form?[...practiceFormExamples(word,form),...extraVerbFormExamples(word,form)]:[
    ...additionalVocabularyExamples(word),practiceWordExample(word),contextualWordPractice(word),...wordForms(word).flatMap(candidate=>
      dictionaryHead(word.polite)==="します"?practiceFormExamples(word,candidate):[practiceFormExample(word,candidate)])
  ];
  for(const sentence of practice){
    if(!sentence)continue;
    const key=sentenceText(sentence).replace(/[。！？、!?.,]/g,"");
    if(seen.has(key))continue;
    const matches=exampleMatches(sentence.tokens,spellings);
    if(!contextualExample(sentence,matches))continue;
    seen.add(key);
    sentence.romaji=sentence.tokens.map(token=>token[2]).join(" ");
    const entry={sentence,matches};
    if(exampleMatches(sentence.tokens,headwords).size)result.push(entry);
    else variants.push(entry);
  }
  // For exact conjugations, no other form may replace the requested form.
  // For the headword, other inflections are useful only as a fallback.
  return [...simpleExamples(result,limit),...simpleExamples(variants,Math.max(0,limit-result.length))];
}
function closeInlineExamples(container){
  for(const example of container.querySelectorAll(".inline-example:not([hidden])")){
    example.hidden=true;
    example.previousElementSibling.setAttribute("aria-expanded","false");
  }
}
function formTestToggle(card,forms,label){
  card.setAttribute("data-form-test","");
  const toggle=btn("",()=>{
    const active=card.toggleAttribute("data-form-test");
    if(active){
      closeInlineExamples(forms);
      for(const item of forms.querySelectorAll(".vocabulary-form[data-test-revealed]")){
        delete item.dataset.testRevealed;
        const reveal=item.querySelector(".form-test-reveal");
        reveal.setAttribute("aria-label",reveal.dataset.revealLabel);
        reveal.setAttribute("aria-expanded","false");
      }
    }
    toggle.classList.toggle("selected",active);
    toggle.setAttribute("aria-pressed",String(active));
    toggle.title=(active?"Show ":"Hide ")+label;
  },"form-test-toggle selected");
  toggle.setAttribute("aria-label","Test "+label);
  toggle.setAttribute("aria-pressed","true");
  toggle.title="Show "+label;
  const svgNamespace="http://www.w3.org/2000/svg";
  const icon=document.createElementNS(svgNamespace,"svg");
  icon.setAttribute("viewBox","0 0 24 24");
  icon.setAttribute("aria-hidden","true");
  const eye=document.createElementNS(svgNamespace,"path");
  eye.setAttribute("d","M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z");
  const pupil=document.createElementNS(svgNamespace,"circle");
  pupil.setAttribute("cx","12");
  pupil.setAttribute("cy","12");
  pupil.setAttribute("r","2.5");
  const slash=document.createElementNS(svgNamespace,"path");
  slash.setAttribute("d","M4 4l16 16");
  slash.classList.add("form-test-slash");
  icon.append(eye,pupil,slash);
  toggle.append(icon);
  return toggle;
}
function sentenceSizeControl(){
  const group=el("div","sentence-size");
  group.setAttribute("role","group");
  group.setAttribute("aria-label","Sentence size");
  const sizes=[["small","Small"],["big","Big"]];
  const buttons=sizes.map(([size,label])=>btn(label,()=>{
    if(prefs.sentenceSize===size)return;
    prefs.sentenceSize=size;
    storePrefs();
    update();
  }));
  function update(){
    const current=prefs.sentenceSize==="small"?"small":"big";
    document.documentElement.dataset.sentenceSize=current;
    buttons.forEach((button,index)=>{
      const selected=sizes[index][0]===current;
      button.classList.toggle("selected",selected);
      button.setAttribute("aria-pressed",String(selected));
    });
  }
  update();
  return add(group,...buttons);
}
function vocabularyExampleButton(word,form=null){
  const examples=vocabularyExamples(word,form);
  if(!examples.length)return null;
  let inline=null;
  const trigger=btn("Example",()=>{
    const wasOpen=inline&&!inline.hidden;
    closeInlineExamples(main);
    if(wasOpen)return;
    if(!inline){
      inline=wordExampleContent(examples,form);
      trigger.after(inline);
    }
    inline.hidden=false;
    trigger.setAttribute("aria-expanded","true");
  },"example-trigger");
  trigger.setAttribute("aria-expanded","false");
  return trigger;
}
function englishReveal(english){
  const description=para(english,"sentence-text english-translation");
  description.hidden=true;
  const control=btn("",event=>{
    event.stopPropagation();
    const show=description.hidden;
    description.hidden=!show;
    control.setAttribute("aria-expanded",String(show));
    control.setAttribute("aria-label",show?"Hide English":"Show English");
    control.title=show?"Hide English":"Show English";
  },"english-eye");
  control.setAttribute("aria-expanded","false");
  control.setAttribute("aria-label","Show English");
  control.title="Show English";
  const icon=document.createElementNS("http://www.w3.org/2000/svg","svg");
  icon.setAttribute("viewBox","0 0 24 24");icon.setAttribute("aria-hidden","true");
  const eye=document.createElementNS("http://www.w3.org/2000/svg","path");
  eye.setAttribute("d","M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z");
  const pupil=document.createElementNS("http://www.w3.org/2000/svg","circle");
  pupil.setAttribute("cx","12");pupil.setAttribute("cy","12");pupil.setAttribute("r","2.5");
  const slash=document.createElementNS("http://www.w3.org/2000/svg","path");
  slash.setAttribute("d","M4 4l16 16");slash.classList.add("english-eye-slash");
  icon.append(eye,pupil,slash);control.append(icon);
  return add(el("div","english-reveal"),control,description);
}
// Self-assessment is stored locally, independently of imported study packs.
const studyResults=load("nb.studyResults",{})||{};
function assessmentKey(kind,lessonId,id){return JSON.stringify([kind,Number(lessonId),id])}
function resultFor(item){return studyResults[item.resultKey]||(item.sentence&&known[sentenceKey(item.sentence)]?"known":"")}
function assessmentButtons(item,onChange){
  const controls=el("div","assessment-buttons");
  const options=[["known","✓","I knew it"],["review","○","I did not know it"]];
  const buttons=options.map(([value,label,title])=>{
    const control=btn(label,event=>{
      event.stopPropagation();
      const next=resultFor(item)===value?"":value;
      if(next)studyResults[item.resultKey]=next;else delete studyResults[item.resultKey];
      if(!save("nb.studyResults",studyResults))notice="Study result could not be saved on this device.";
      if(item.sentence)mark({...item.sentence,kind:"sentences"},next==="known");
      refresh();onChange();
    },"assessment-button assessment-"+value);
    control.setAttribute("aria-label",title);control.title=title;
    return control;
  });
  function refresh(){const status=resultFor(item);buttons.forEach((button,index)=>{const active=status===options[index][0];button.setAttribute("aria-pressed",String(active));button.classList.toggle("selected",active)})}
  refresh();controls.append(...buttons);return controls;
}
function assessmentSection(title,items,renderItem){
  const section=el("section","assessment-section");
  if(title)section.append(el("h2","",title));
  const selector=el("div","assessment-filters");
  selector.setAttribute("role","group");selector.setAttribute("aria-label","Filter study results");
  const content=el("div","assessment-list");
  let filter="all";
  const options=[["all","All"],["review","○ Review"],["known","✓ Known"],["new","Unmarked"]];
  const buttons=options.map(([value,label])=>btn(label,()=>{filter=value;draw()},"assessment-filter"));
  selector.append(...buttons);section.append(selector,content);
  function draw(){
    buttons.forEach((button,index)=>{const active=options[index][0]===filter;button.classList.toggle("selected",active);button.setAttribute("aria-pressed",String(active))});
    content.replaceChildren();
    let visible=items.filter(item=>filter==="all"||resultFor(item)===(filter==="new"?"":filter));
    if(!visible.length)content.append(para("No items in this filter.","muted"));
    for(const item of visible)content.append(renderItem(item,()=>{if(filter!=="all")draw()}));
  }
  draw();return section;
}
function sentenceAssessmentItem(sentence,lessonId){return {sentence,resultKey:assessmentKey("sentence",lessonId,sentence.id||sentenceText(sentence)),lessonId}}
function assessedSentenceCard(item,onChange,showLesson=false){
  const content=card();
  if(showLesson)content.append(el("small","muted","Lesson "+titleId(item.lessonId)+(item.sentence.page?" · PDF p."+item.sentence.page:"")));
  content.append(sentenceLine(item.sentence),add(el("div","sentence-study-actions"),englishReveal(item.sentence.en),assessmentButtons(item,onChange)));
  return content;
}
function wordExampleContent(examples,form=null){
  let index=0;
  const count=el("small","example-count");
  count.setAttribute("aria-live","polite");
  const block=el("div","word-example");
  const source=el("small","word-example-source");
  const info=add(el("div","word-example-info"),count,source);
  const controls=examples.length>1?add(el("div","word-example-controls"),btn("Next example",()=>{
    index=(index+1)%examples.length;
    showExample();
  },"next-example")):null;
  function showExample(){
    const {sentence,matches,lesson}=examples[index];
    const tokens=form?formExampleTokens(sentence,form):sentence.tokens;
    const highlighted=form?exampleMatches(tokens,new Set([form.jp])):matches;
    block.replaceChildren(sentenceLine({...sentence,tokens},highlighted),englishReveal(sentence.en));
    source.textContent=lesson?"Lesson "+titleId(lesson):"Practice example";
    count.textContent=examples.length>1?(index+1)+" / "+examples.length:"";
  }
  showExample();
  return add(el("div","inline-example example-content"),add(el("div","word-example-header"),info,controls),block);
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
    const step=el("li","time-diagram-step");
    step.title=reading+" · "+label;
    if(jp===active)step.setAttribute("aria-current","true");
    if(icon)step.append(el("span","time-diagram-icon",icon));
    if(layout.startsWith("calendar"))step.append(el("strong","",label));
    else step.append(el("strong","",prefs.romaji?reading:jp),el("small","",label));
    list.append(step);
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
  if((group==="Days of the month"||date)&&!counterReference(word.jp,word.romaji,word))visuals.append(timeDiagram("Days of the month",calendarDiagramSteps("日",31),date?.[2]||head,"calendar"));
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
  const source=isVocabulary?mergeVocabularyVariants(entries(kind)):entries(kind);
  const items=source.filter(group=>variantMembers(group).some(item=>{
    const japanese=isVocabulary?[item.jp,item.polite,item.kana].join(" "):sentenceText(item);
    if(normalize(japanese+" "+item.romaji+" "+item.en).includes(query))return true;
    return isVocabulary&&wordForms(item).some(form=>
      [form.jp,form.ro,form.plain,form.plainJp].some(value=>normalize(value).replace(/\s+/g,"").includes(query.replace(/\s+/g,"")))
    );
  }));
  list.replaceChildren(para(items.length+" "+(isVocabulary?"vocabulary cards":"sentences"),"muted"));
  if(!items.length){
    list.append(para(lessons.length?"No matching items.":"Import your lesson pack first.","muted"));
    return;
  }
  if(isVocabulary){
    if(guidedOnScreen()||vocabularyMode()!=="list"){
      vocabularyGroups(list,items,Boolean(query),guidedOnScreen()||vocabularyMode()==="topic");
    }else{
      const rows=vocabularyWordGrid(items,{showLesson:true,showVerbClass:prefs.scope!=="all"},true);
      list.append(rows);
    }
    return;
  }
  list.append(assessmentSection("",items.map(s=>sentenceAssessmentItem(s,s.lesson)),(item,change)=>assessedSentenceCard(item,change,true)));
}
function study(kind){main.append(add(el("div","study-material-back-bar"),btn("← Back",()=>{
  if(kind==="words"&&closeVocabularyFocus())return;
  if(prefs.scope==="all")nav("lessons");else launchLesson(prefs.scope,"lesson");
},"study-material-back")));header(kind==="words"?"Vocabulary":"Sentences",kind==="words"?"Tap a word for example sentences and forms.":"Read the word shapes from left to right.");if(!guidedOnScreen())main.append(listControls(kind));if(kind==="sentences")main.append(legend());let d=el("div");d.id="list";main.append(d);drawList(kind)}
function resetDeck(){deck=shuffle(entries(prefs.practiceType).filter(x=>!prefs.onlyNew||!known[key(x)]));index=0;flipped=false;selected=-1;score=0;attempts=0;prepareChoices()}
function prepareChoices(){let x=deck[index];if(!x){choices=[];return}let field=prefs.direction==="jp"?"en":"jp",correct=field==="en"?x.en:(x.kind==="sentences"?sentenceText(x):x.jp);let pool=entries(prefs.practiceType,lessons),seen=new Set([correct]),wrong=[];for(const item of shuffle(pool)){let val=field==="en"?item.en:(item.kind==="sentences"?sentenceText(item):item.jp);if(seen.has(val))continue;seen.add(val);wrong.push({label:val,correct:false,item});if(wrong.length>=3)break}choices=shuffle([{label:correct,correct:true,item:x},...wrong]);selected=-1}
function nextCard(markValue){let x=deck[index];if(x&&typeof markValue==="boolean")mark(x,markValue);index++;flipped=false;prepareChoices();render()}
function promptNode(x,wordNode=wordCard){if(prefs.direction==="en")return el("div",x.kind==="sentences"?"jp-large sentence-text":"jp-large",x.en);return x.kind==="sentences"?sentenceLine(x,null,false):wordNode(x)}
function answerNode(x,wordNode=wordCard){let d=el("div","stack");if(prefs.direction==="jp")d.append(el("strong",x.kind==="sentences"?"sentence-text":"",x.en));else d.append(x.kind==="sentences"?sentenceLine(x,null,false):wordNode(x));if(x.polite)d.append(para("Polite: "+x.polite,"muted"));return d}
function flashcardContent(item){
  const flash=card();
  flash.classList.add("flash");
  let examplesPanel;
  function wordWithExamples(word){
    const trigger=btn("",()=>{
      if(!examplesPanel){
        const examples=vocabularyExamples(word);
        examplesPanel=examples.length
          ?wordExampleContent(examples)
          :add(el("div","inline-example example-content"),para("No example sentences are available for this word.","muted"));
        examplesPanel.id="flashcard-examples";
        examplesPanel.classList.add("flashcard-examples");
        examplesPanel.hidden=true;
        flash.append(examplesPanel);
        trigger.setAttribute("aria-controls",examplesPanel.id);
      }
      examplesPanel.hidden=!examplesPanel.hidden;
      trigger.setAttribute("aria-expanded",String(!examplesPanel.hidden));
    },"flashcard-word-trigger");
    trigger.setAttribute("aria-expanded","false");
    trigger.setAttribute("aria-label","Example sentences for "+(prefs.romaji&&word.romaji?word.romaji:word.jp));
    trigger.append(wordCard(word));
    return trigger;
  }
  flash.append(promptNode(item,wordWithExamples));
  if(flipped)flash.append(answerNode(item,wordWithExamples));
  else flash.append(btn("Reveal answer",()=>{flipped=true;render()},"primary"));
  return flash;
}
function practice(){if(prefs.scope!=="all")main.append(add(el("div","study-material-back-bar"),btn("← Lesson",()=>launchLesson(prefs.scope,"lesson"),"study-material-back")));header("Practice","Choose a lesson or review the entire course.");main.append(menuItem("Interactive Builder","Build sentences and practice grammar",()=>openInteractive(prefs.scope)));main.append(btn("Fill in the blanks",()=>nav("blanks"),"full"));main.append(scopeControl());let settings=el("div","stack");for(const [k,opts] of [["practiceType",[["words","Words"],["sentences","Sentences"]]],["mode",[["flash","Flashcards"],["quiz","Multiple choice"]]],["direction",[["jp","Japanese → English"],["en","English → Japanese"]]]]){let c=el("div","actionrow");for(const [v,t] of opts)c.append(btn(t,()=>{prefs[k]=v;storePrefs();resetDeck();render()},prefs[k]===v?"selected":""));settings.append(c)}settings.append(btn(prefs.onlyNew?"✓ Unlearned only":"All items",()=>{prefs.onlyNew=!prefs.onlyNew;storePrefs();resetDeck();render()},prefs.onlyNew?"selected":""));main.append(settings);if(!deck.length){main.append(card(para("No items for this selection."),btn("Study all items",()=>{prefs.onlyNew=false;storePrefs();resetDeck();render()})));return}if(index>=deck.length){main.append(card(el("h2","","Session complete"),para(prefs.mode==="quiz"?score+" correct out of "+attempts+" questions.":"You reviewed "+deck.length+" items."),btn("Shuffle and repeat",()=>{resetDeck();render()},"primary full")));return}let x=deck[index];main.append(card(row(el("small","",String(index+1)+" / "+deck.length),el("small","","Lesson "+titleId(x.lesson))),bar(index,deck.length)));if(prefs.mode==="flash"){main.append(flashcardContent(x),actions(btn("Study again",()=>nextCard(false)),btn("✓ I know it",()=>nextCard(true),"primary")),actions(btn("‹ Previous",()=>{if(index>0){index--;flipped=false;prepareChoices();render()}}),btn("Skip ›",()=>nextCard())))}else{let f=card(promptNode(x));for(let i=0;i<choices.length;i++){let c=choices[i],b=btn(prefs.direction==="en"&&prefs.romaji?(c.item.romaji||c.label)+" · "+c.label:c.label,()=>{if(selected>=0)return;selected=i;attempts++;if(c.correct){score++;mark(x,true)}else mark(x,false);render()},"choice"+(x.kind==="sentences"?" sentence-text":"")+(selected>=0?(c.correct?" good":i===selected?" bad":""):""));b.disabled=selected>=0;f.append(b)}if(selected>=0){f.append(para(choices[selected].correct?"Correct!":"Not quite. Here is the answer."),answerNode(x),btn("Next question",()=>nextCard(),"primary full"))}main.append(f,para(score+" correct / "+attempts+" answered","muted"))}}

let blankScope=load("nb.blankScope","all"),blankMode=load("nb.blankMode","choice"),blankDeck=[],blankIndex=0,blankScore=0,blankAttempts=0,blankResult=null,blankOptions=[],blankPool=[];
const previousBlankRounds=new Map();
function blankLessons(){if(blankScope==="all")return lessons;const [mode,id]=blankScope.split(":");return lessons.filter(l=>mode==="through"?l.id<=Number(id):l.id===Number(id))}
const blankNorm=s=>normalize(s).replace(/[\s'’.,!?。！？、-]/g,"");
function blankAnswer([jp,type,reading]){
  return type!=="part"&&type!=="end"&&blankNorm(reading)&&!reading.includes("/")&&
    /[a-z]/i.test(reading)&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(reading)&&
    !/^(?:はい|いいえ)[、,]?$/u.test(jp);
}
function resetBlanks(){
  const candidates=new Map();
  const pool=[];
  for(const lesson of blankLessons()){
    for(const word of lesson.words){
      const token=[word.jp,word.type,word.romaji];
      if(blankAnswer(token))pool.push({token,lesson:lesson.id});
    }
    for(const sentence of lesson.sentences){
      if(sentence.tokens.length<2)continue;
      const readings=sentenceReadings(sentence);
      if(!readings)continue;
      const tokens=sentence.tokens.map(([jp,type],index)=>[jp,type,readings[index]]);
      const positions=tokens.flatMap((token,index)=>blankAnswer(token)?[index]:[]);
      if(!positions.length)continue;
      const key=blankNorm(sentenceText(sentence).normalize("NFKC"));
      if(candidates.has(key))continue;
      const index=positions[Math.floor(Math.random()*positions.length)];
      const lessonId=lesson.id;
      candidates.set(key,{s:{...sentence,tokens},i:index,t:tokens[index],lesson:lessonId});
      for(const i of positions)pool.push({token:tokens[i],lesson:lessonId});
    }
  }
  const previous=previousBlankRounds.get(blankScope)??new Set();
  const keys=shuffle([...candidates.keys()]);
  const selected=[...keys.filter(key=>!previous.has(key)),...keys.filter(key=>previous.has(key))].slice(0,20);
  previousBlankRounds.set(blankScope,new Set(selected));
  blankDeck=shuffle(selected).map(key=>candidates.get(key));
  blankPool=pool;
  blankIndex=blankScore=blankAttempts=0;
  prepareBlank();
}
function prepareBlank(){
  blankResult=null;
  blankOptions=[];
  const q=blankDeck[blankIndex];
  if(!q)return;
  const seen=new Set([blankNorm(q.t[2])]);
  const spellings=new Set(q.s.tokens.map(token=>blankNorm(token[0])));
  const nearby=[],sameType=[],other=[];
  for(const entry of shuffle(blankPool)){
    const matchesType=entry.token[1]===q.t[1];
    const options=matchesType?(entry.lesson===q.lesson?nearby:sameType):other;
    options.push(entry.token);
  }
  const wrong=[];
  for(const token of [...nearby,...sameType,...other]){
    const key=blankNorm(token[2]);
    const spelling=blankNorm(token[0]);
    if(seen.has(key)||spellings.has(spelling))continue;
    seen.add(key);
    spellings.add(spelling);
    wrong.push(token);
    if(wrong.length===3)break;
  }
  blankOptions=shuffle([q.t,...wrong]);
}
function blankToken(t,hidden){if(!hidden){const shape=studyToken(t[0],t[1],t[2]);return shape}const shape=token(t[0],t[1]);shape.replaceChildren(document.createTextNode("…"));shape.classList.add("blank-shape");shape.setAttribute("aria-label","Missing word");return add(el("span","token-pair"),shape,el("span","token-jp","?"))}
function checkBlank(value){if(blankResult!==null||!value.trim())return;const q=blankDeck[blankIndex];blankResult=blankNorm(value)===blankNorm(q.t[2]);blankAttempts++;if(blankResult)blankScore++;save("nb.blankStats",{attempts:(load("nb.blankStats",{}).attempts||0)+1,correct:(load("nb.blankStats",{}).correct||0)+(blankResult?1:0)});render()}
function fillBlanks(){if(prefs.scope!=="all")main.append(add(el("div","study-material-back-bar"),btn("← Lesson",()=>launchLesson(prefs.scope,"lesson"),"study-material-back")));header("Fill in the blanks","Complete the colored sentence with the missing word.");let sel=el("select","full");sel.setAttribute("aria-label","Lessons for fill in the blanks");for(const [v,t] of [["all","All lessons"],...lessons.flatMap(l=>[["only:"+l.id,"Lesson "+titleId(l.id)+" only · "+l.title],["through:"+l.id,"Lessons 01–"+titleId(l.id)+" · cumulative"]])]){let o=el("option","",t);o.value=v;sel.append(o)}sel.value=blankScope;sel.onchange=()=>{blankScope=sel.value;save("nb.blankScope",blankScope);resetBlanks();render()};main.append(sel,actions(...[["choice","Word bank"],["type","Type romaji"]].map(([v,t])=>btn(t,()=>{blankMode=v;save("nb.blankMode",v);render()},blankMode===v?"selected":""))));if(!blankDeck.length){main.append(card(para("No sentences are available for this selection."),btn("Start again",()=>{resetBlanks();render()})));return}if(blankIndex>=blankDeck.length){main.append(card(el("h2","","Session complete"),para(blankScore+" / "+blankAttempts+" correct"),btn("New round",()=>{resetBlanks();render()},"primary full")));return}const q=blankDeck[blankIndex];main.append(card(row(el("small","","Question "+(blankIndex+1)+" / "+blankDeck.length),el("small","","Lesson "+titleId(q.lesson))),bar(blankIndex,blankDeck.length),para(blankScore+" correct / "+blankAttempts+" answered","muted")));let line=el("div","cardline blank-line sentence-line");q.s.tokens.forEach((t,i)=>line.append(blankToken(t,i===q.i&&blankResult===null)));let question=card(el("small","","Complete the sentence"),line,para(q.s.en,"blank-english sentence-text"));if(blankResult===null){if(blankMode==="choice"){let bank=el("div","blank-bank");for(const t of blankOptions){let b=btn("",()=>checkBlank(t[2]),"blank-option");b.append(token(t[2],t[1]));bank.append(b)}question.append(el("small","","Choose a word"),bank)}else{let form=el("form","stack"),inp=el("input","blank-input");inp.placeholder="Type missing romaji";inp.autocomplete="off";inp.autocapitalize="none";inp.spellcheck=false;inp.required=true;let submit=el("button","primary full","Check answer");submit.type="submit";form.append(inp,submit);form.onsubmit=e=>{e.preventDefault();checkBlank(inp.value)};question.append(form)}}else{question.append(para(blankResult?"Correct!":"Not quite. Correct answer: "+q.t[2],blankResult?"blank-correct":"blank-wrong"),btn("Next question",()=>{blankIndex++;prepareBlank();render()},"primary full"))}main.append(question,btn("Skip question",()=>{blankIndex++;prepareBlank();render()},"full"),para("Words and answer choices come only from the selected lessons. The English translation stays visible.","muted"))}

let currentLesson=load("nb.currentLesson",1),reviewRecords=load("nb.reviewRecords",{}),reviewSession=[],reviewIndex=0,reviewReveal=false,reviewStarted=false,grammarTab="lesson",trainerVerb="";
function menuItem(title,desc,fn){let b=btn("",fn,"menu-item");b.append(add(el("span","grow"),el("strong","",title),el("small","",desc)),el("span","menu-chevron","›"));return b}
function launchLesson(id,to){currentLesson=Number(id);save("nb.currentLesson",currentLesson);chooseScope(id);blankScope="only:"+id;save("nb.blankScope",blankScope);nav(to)}
function startVocabularyReview(){
  if(!reviewStarted){
    reviewSession=dueWords().slice(0,15);reviewIndex=0;reviewReveal=false;reviewStarted=true;
  }
  nav("review");
}
function progressPage(){
  const total=progress(lessons),due=dueWords().length;
  header("Progress & Review","Track your learning and revisit difficult items.");
  main.append(smartReviewCard());
  const wordReview=reviewStarted?"Resume vocabulary review":"Vocabulary review";
  main.append(menuItem(wordReview,reviewStarted?(reviewIndex+" / "+reviewSession.length+" reviewed"):(due+" words ready · up to 15 per round"),startVocabularyReview));
  main.append(card(
    el("h3","","Vocabulary"),bar(total.learned,total.words),
    para(total.learned+" / "+total.words+" words learned","muted"),
    el("h3","","Sentences"),bar(total.slearned,total.sentences),
    para(total.slearned+" / "+total.sentences+" sentences learned","muted")
  ));
  const lesson=findLesson(currentLesson)||lessons[0];
  if(lesson)main.append(menuItem("Continue lesson","Lesson "+titleId(lesson.id)+" · "+lesson.title,()=>launchLesson(lesson.id,"lesson")));
  main.append(advancedProgressCard(),menuItem("Today's Study","Mixed interactive training",()=>launchMixed("daily")));
  const tools=el("details","progress-practice-tools");
  tools.append(el("summary","","More practice"),menuItem("Flashcards & quiz","Choose lesson, direction and mode",()=>nav("practice")),menuItem("Fill in the blanks","Complete sentence cards",()=>nav("blanks")));
  main.append(tools);
}
// Instant, local dictionary: search every lesson without changing study scope.
let searchDialog=null, searchRefresh=null, searchIndexSource=null, searchIndex=[];
const searchFold=value=>String(value??"").normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)).replace(/[āáàâä]/g,"a").replace(/[īíìîï]/g,"i").replace(/[ūúùûü]/g,"u").replace(/[ēéèêë]/g,"e").replace(/[ōóòôö]/g,"o").replace(/[’']/g,"").replace(/[^\p{L}\p{N}ー]+/gu," ").trim();
const searchCompact=value=>searchFold(value).replace(/ /g,"");
function searchReadings(value){
  const text=String(value??"").normalize("NFKC").toLowerCase();
  const expanded=text.replace(/ā/g,"aa").replace(/ī/g,"ii").replace(/ū/g,"uu").replace(/ē/g,"ee").replace(/ō/g,"ou");
  return [...new Set([searchFold(text),searchCompact(text),searchFold(expanded),searchCompact(expanded),searchCompact(expanded.replace(/ou/g,"oo"))].filter(Boolean))];
}
const kanaSearchMap=Object.fromEntries("あ:a い:i う:u え:e お:o か:ka き:ki く:ku け:ke こ:ko が:ga ぎ:gi ぐ:gu げ:ge ご:go さ:sa し:shi す:su せ:se そ:so ざ:za じ:ji ず:zu ぜ:ze ぞ:zo た:ta ち:chi つ:tsu て:te と:to だ:da ぢ:ji づ:zu で:de ど:do な:na に:ni ぬ:nu ね:ne の:no は:ha ひ:hi ふ:fu へ:he ほ:ho ば:ba び:bi ぶ:bu べ:be ぼ:bo ぱ:pa ぴ:pi ぷ:pu ぺ:pe ぽ:po ま:ma み:mi む:mu め:me も:mo や:ya ゆ:yu よ:yo ら:ra り:ri る:ru れ:re ろ:ro わ:wa を:wo ん:n ゔ:vu".split(" ").map(s=>s.split(":")));
function kanaSearchReading(value){
  const s=searchFold(value).replace(/ /g,"");if(!/^[ぁ-ゖー]+$/u.test(s))return "";
  let out="",double=false;
  for(let i=0;i<s.length;i++){
    const c=s[i];if(c==="っ"){double=true;continue}
    if(c==="ー"){out+=out.match(/[aeiou]$/)?.[0]||"";continue}
    let r=kanaSearchMap[c];if(!r)return "";
    if(/[ゃゅょ]/.test(s[i+1]||"")&&r.endsWith("i")){r=r.slice(0,-1)+(["shi","chi","ji"].includes(r)?"":"y")+({"ゃ":"a","ゅ":"u","ょ":"o"}[s[++i]])}
    if(double){out+=r.startsWith("ch")?"t":r[0];double=false}
    out+=r;
  }return out;
}
function localDictionaryIndex(){
  if(searchIndexSource===lessons)return searchIndex;
  searchIndexSource=lessons;
  searchIndex=entries("words",lessons).map(word=>{
    const aliases=[];
    function alias(text,weight,form=null){
      for(const value of searchReadings(text))aliases.push({value,weight,form});
    }
    for(const raw of [word.romaji,word.jp,word.polite,word.kana]){
      if(!raw)continue;
      const parts=String(raw).split(/[／/]/).flatMap(x=>[x,dictionaryHead(x),...Array.from(x.matchAll(/[（(]([^）)]+)[）)]/g),m=>m[1])]);
      for(const x of parts){alias(x,15);alias(kanaSearchReading(x),12)}
    }
    for(const f of wordForms(word)){
      for(const t of [f.jp,f.ro,f.plainJp,f.plain])if(t)alias(t,10,f);
    }
    const english=searchFold(word.en),meanings=String(word.en).replace(/\([^)]*\)/g,"").split(/[;,/]/);
    for(const m of meanings){alias(m,8);alias(m.trim().replace(/^to\s+/i,""),9)}
    alias(word.en,4);
    return {word,aliases,english};
  });
  return searchIndex;
}
function lookupWords(query){
  const q=searchFold(query),compact=searchCompact(query);
  if(!q)return [];
  const matches=[];
  for(const entry of localDictionaryIndex()){
    let best=0,form=null;
    for(const a of entry.aliases){
      const vv=a.value,vc=vv.replace(/ /g,"");let score=0;
      if(vv===q||vc===compact)score=100+a.weight;
      else if(vv.startsWith(q)||vc.startsWith(compact))score=70+a.weight;
      else if(vv.split(" ").includes(q))score=55+a.weight;
      else if(compact.length>=2&&(vv.includes(q)||vc.includes(compact)))score=35+a.weight;
      if(score>best){best=score;form=a.form}
    }
    if(best)matches.push({word:entry.word,score:best,form});
  }
  return matches.sort((a,b)=>b.score-a.score||a.word.romaji.length-b.word.romaji.length||a.word.lesson-b.word.lesson);
}
// English glosses for the actual conjugated forms. Japanese often omits the
// subject; the glosses deliberately leave it open instead of assuming "I".
const verbFormGlosses={
  "言う":["say","said"],
  "申す":["say / give one's name","said / gave one's name","do not / will not say (humble)","did not say (humble)","let me say / speak (humble)"],
  "呼ぶ":["call someone","called someone"],
  "行く":["go / will go","went"],
  "来る":["come / will come","came"],
  "参る":["go or come","went or came"],
  "いらっしゃる":["go, come or be present","went, came or was present","do not go or come / is not present","did not go or come / was not present"],
  "食べる":["eat","ate"],
  "着る":["put on / wear clothes","put on / wore clothes"],
  "履く":["put on / wear shoes or lower-body clothing","put on / wore shoes or lower-body clothing"],
  "脱ぐ":["take off clothes or shoes","took off clothes or shoes"],
  "飲む":["drink","drank"],
  "起きる":["get up","got up"],
  "買う":["buy","bought"],
  "見る":["see / watch","saw / watched"],
  "聞く":["listen / hear","listened / heard"],
  "読む":["read","read (past)"],
  "分かります":["understand / know","understood / knew"],
  "おっしゃる":["say","said"],
  "いたす":["do","did"],
  "書く":["write","wrote"],
  "いる":["be present / exist","was present / existed","is not present / does not exist","was not present / did not exist","let's stay (there)"],
  "勉強する":["study","studied"],
  "料理する":["cook","cooked"],
  "食事する":["have a meal","had a meal"],
  "買い物する":["shop","shopped"],
  "仕事する":["work","worked"]
};
const adjectiveFormGlosses={
  "高い":"expensive / high / tall","安い":"cheap / inexpensive",
  "寒い":"cold (weather)","暖かい":"warm (weather)","涼しい":"cool (weather)",
  "元気":"well / energetic","お元気":"well","きれい":"clean / pretty"
};
const preferenceFormGlosses={
  "好き":["like","do not like","liked","did not like"],
  "おすき":["like","do not like","liked","did not like"],
  "大好き":["love / really like","do not love / really like","loved / really liked","did not love / really like"],
  "嫌い":["dislike","do not dislike","disliked","did not dislike"],
  "大嫌い":["strongly dislike","do not strongly dislike","strongly disliked","did not strongly dislike"],
  "だめ":["is no good / is not allowed","is not bad / is not prohibited","was no good / was not allowed","was not bad / was not prohibited"]
};
function searchFormEnglish(word,form){
  const head=dictionaryHead(word.jp),label=form.label;
  const verb=["verb","suruverb"].includes(word.type);
  if(verb){
    const gloss=verbFormGlosses[head];
    if(!gloss)return word.en+" · "+label.toLowerCase()+" form";
    const [base,past,negative,pastNegative,suggestion]=gloss;
    const bare=base.replace(/ \/ will \w+$/,"");
    switch(label){
      case "Present / future":return base;
      case "Negative":return negative||"do not / will not "+bare;
      case "Past":return past;
      case "Past negative":return pastNegative||"did not "+bare;
      case "Suggestion":return suggestion||"let's "+bare;
    }
  }else{
    const i=["Present","Negative","Past","Past negative"].indexOf(label);
    if(i>=0){
      if(preferenceFormGlosses[head])return preferenceFormGlosses[head][i];
      const meaning=adjectiveFormGlosses[head]||word.en;
      return ["is ","is not ","was ","was not "][i]+meaning;
    }
  }
  return word.en+" · "+label.toLowerCase()+" form";
}

// Per-form examples are loaded on demand from the same full-sentence
// vocabulary practice library. Keep them independent of the lesson view.
function humbleSayExamples(word,form){
  // Use varied, natural first-person contexts for this humble verb instead
  // of attaching multiple time expressions to the same introduction.
  if(dictionaryHead(word.jp)==="申す"){
    const contexts={
      "Present / future":[
        ["田中~noun~Tanaka|と~part~to","My name is Tanaka."],
        ["私~noun~watashi|から~part~kara|一言~noun~hitokoto","I will say a few words."],
        ["私~noun~watashi|が~part~ga|先に~adv~saki ni","I will speak first."],
        ["ありがとう~phrase~arigatō|と~part~to","I will say thank you."],
        ["最後に~adv~saigo ni|お礼~noun~orei|を~part~o","I will express my thanks at the end."]
      ],
      "Negative":[
        ["そのようなこと~noun~sono yō na koto|は~part~wa","I would not say such a thing."],
        ["私~noun~watashi|は~part~wa|何も~adv~nanimo","I will not say anything."],
        ["余計なこと~noun~yokei na koto|は~part~wa","I will not say anything unnecessary."],
        ["それ以上~adv~sore ijō|は~part~wa","I will not say any more."],
        ["失礼なこと~noun~shitsurei na koto|は~part~wa","I will not say anything rude."]
      ],
      "Past":[
        ["先ほど~time~sakihodo|そう~adv~sō","I said so a moment ago."],
        ["私~noun~watashi|から~part~kara|一言~noun~hitokoto","I said a few words."],
        ["私~noun~watashi|から~part~kara|先に~adv~saki ni","I spoke first."],
        ["最後に~adv~saigo ni|お礼~noun~orei|を~part~o","I expressed my thanks at the end."],
        ["私~noun~watashi|も~part~mo|そう~adv~sō","I said the same thing."]
      ],
      "Past negative":[
        ["失礼なこと~noun~shitsurei na koto|は~part~wa","I did not say anything rude."],
        ["私~noun~watashi|は~part~wa|何も~adv~nanimo","I did not say anything."],
        ["余計なこと~noun~yokei na koto|は~part~wa","I did not say anything unnecessary."],
        ["それ以上~adv~sore ijō|は~part~wa","I did not say any more."],
        ["そのようなこと~noun~sono yō na koto|は~part~wa","I did not say such a thing."]
      ],
      "Suggestion":[
        ["私~noun~watashi|から~part~kara|一言~noun~hitokoto","Allow me to say a few words."],
        ["私~noun~watashi|が~part~ga|先に~adv~saki ni","Let me speak first."],
        ["率直に~adv~socchoku ni","Let me speak frankly."],
        ["もう一度~adv~mō ichido","Let me say it once more."],
        ["最後に~adv~saigo ni|お礼~noun~orei|を~part~o","Allow me to express my thanks at the end."]
      ]
    };
    if(contexts[form.label])return contexts[form.label].map(([prefix,en])=>{
      const sentence=sceneSentence(prefix+"|"+form.jp+"~"+word.type+"~"+form.ro,en);
      return {sentence,matches:exampleMatches(sentence.tokens,new Set([form.jp]))};
    });
  }
  return [];
}
function searchFormExamples(word,form){return vocabularyExamples(word,form)}
// The labels in sentence popups differ from the vocabulary conjugator.
function sentenceExampleStyle(form,type){
  const labels={"Present positive":type==="adj"||type==="na"?"Present":"Present / future","Present negative":"Negative","Past positive":"Past","Past negative":"Past negative"};
  return {...form,label:labels[form.label]||form.label};
}
function sentenceContextFormExamples(first,form,type){
  const label=form.label,past=label.startsWith("Past"),negative=label.includes("negative");
  const phrase=(p,en)=>{const sentence=sceneSentence(p+"|"+form.jp+"~"+type+"~"+form.ro,en);return {sentence,matches:exampleMatches(sentence.tokens,new Set([form.jp]))}};
  if(type==="end"){
    return [["私~noun~watashi","学生~noun~gakusei","I","a student"],["田中さん~noun~Tanaka-san","先生~noun~sensei","Mr. Tanaka","a teacher"],["これ~noun~kore","私の本~noun~watashi no hon","This","my book"],["あそこ~noun~asoko","駅~noun~eki","That place","the station"],["彼~noun~kare","会社員~noun~kaishain","He","a company employee"]].map(([sub,pred,en,meaning])=>phrase(sub+"|は~part~wa|"+pred,en+" "+(past?"was":en==="I"?"am":"is")+(negative?" not ":" ")+meaning+"."));
  }
  // Verbs that occur in lesson sentences but lack a standalone conjugatable
  // dictionary entry. Use contextual Japanese and matching English clauses.
  const extra={
    "分かります":[["日本語~noun~nihongo|が~part~ga","understand Japanese","understood Japanese"],["意味~noun~imi|が~part~ga","understand the meaning","understood the meaning"],["理由~noun~riyū|が~part~ga","understand the reason","understood the reason"],["答え~noun~kotae|が~part~ga","know the answer","knew the answer"],["説明~noun~setsumei|が~part~ga","understand the explanation","understood the explanation"]],
    "住んでいます":[["日本~noun~Nihon|に~part~ni","live in Japan","lived in Japan"],["東京~noun~Tōkyō|に~part~ni","live in Tokyo","lived in Tokyo"],["守谷~noun~Moriya|に~part~ni","live in Moriya","lived in Moriya"],["駅の近く~noun~eki no chikaku|に~part~ni","live near the station","lived near the station"],["家族と~noun~kazoku to|一緒に~adv~issho ni","live with my family","lived with my family"]],
    "勉強しています":[["日本語~noun~nihongo|を~part~o","am studying Japanese","was studying Japanese"],["英語~noun~eigo|を~part~o","am studying English","was studying English"],["家~noun~ie|で~part~de","am studying at home","was studying at home"],["図書館~noun~toshokan|で~part~de","am studying in the library","was studying in the library"],["毎日~time~mainichi","study every day","studied every day"]],
    "お願いします":[["今回~time~konkai|は~part~wa","will ask for your help this time","asked for your help this time"],["仕事~noun~shigoto|を~part~o","will ask you to do the work","asked you to do the work"],["説明~noun~setsumei|を~part~o","will ask for an explanation","asked for an explanation"],["先生~noun~sensei|に~part~ni","will ask the teacher","asked the teacher"],["予約~noun~yoyaku|を~part~o","will ask you to make a reservation","asked you to make a reservation"]],
    "くださいます":[["先生~noun~sensei|が~part~ga|本~noun~hon|を~part~o","The teacher gives me a book","The teacher gave me a book"],["先生~noun~sensei|が~part~ga|水~noun~mizu|を~part~o","The teacher gives me water","The teacher gave me water"],["田中さん~noun~Tanaka-san|が~part~ga|お茶~noun~ocha|を~part~o","Mr. Tanaka gives me tea","Mr. Tanaka gave me tea"],["先生~noun~sensei|が~part~ga|コーヒー~noun~kōhī|を~part~o","The teacher gives me coffee","The teacher gave me coffee"],["田中さん~noun~Tanaka-san|が~part~ga|パン~noun~pan|を~part~o","Mr. Tanaka gives me bread","Mr. Tanaka gave me bread"]]
  };
  const key=first.jp==="お願いいたします"?"お願いします":first.jp;
  if(!extra[key])return [];
  return extra[key].map(([p,present,previous])=>{
    let en=past?previous:present;
    if(key==="くださいます"){
      if(negative)en=past?en.replace(" gave "," did not give "):en.replace(" gives "," does not give ");
    }else{
      if(negative){
        if(past&&previous.startsWith("was "))en="was not "+previous.slice(4);
        else if(!past&&present.startsWith("am "))en="am not "+present.slice(3);
        else if(past){
          const base=present.replace(/^will /,"").replace(/^am studying /,"study ");
          en="did not "+base;
        }else if(present.startsWith("will "))en="will not "+present.slice(5);
        else en="do not "+present;
      }
      en="I "+en;
    }
    return phrase(p,en+".");
  });
}
const sentenceFormAliases={"はきます":"履きます","すきです":"好きです","しずかです":"静かです","お好きです":"おすきです","むずかしいです":"難しいです","おもしろいです":"面白いです","やさしいです":"易しいです"};
function sentenceFormExamples(first,actual,type){
  const contextual=sentenceContextFormExamples(first,actual,type);
  if(contextual.length)return simpleExamples(contextual);
  const adj=type==="adj"||type==="na",head=sentenceFormAliases[first.jp]||first.jp;
  // Exact Japanese spelling first: kimasu (come) and kimasu (wear) must
  // never be confused just because their readings match.
  let word=entries("words",lessons).find(w=>wordForms(w)[0]?.jp===head);
  if(!word&&!adj&&verbPracticeContexts[head])word={jp:head,polite:head,romaji:first.ro,type,en:""};
  if(!word&&adj){
    const root=head.replace(/です$/,"");
    word=entries("words",lessons).find(w=>dictionaryHead(w.jp)===root&&["adj","na"].includes(w.type));
  }
  const styled=sentenceExampleStyle(actual,type);
  if(!word)return vocabularyExamples({jp:first.jp,polite:first.jp,romaji:first.ro,type},styled);
  const canonical=wordForms(word).find(f=>f.label===styled.label);
  const target=canonical?(actual.casual?{...canonical,jp:canonical.plainJp,ro:canonical.plain,casual:true}:canonical):styled;
  const examples=vocabularyExamples(word,target);
  if(target.jp===actual.jp)return examples;
  // Convert a spelling variant in the exact matching phrase only.
  return examples.map(e=>{
    const indexes=exampleMatches(e.sentence.tokens,new Set([target.jp]));
    if(!indexes.size)return null;
    const tokens=[];let replaced=false;const readings=sentenceReadings(e.sentence,target);
    for(const [i,t] of e.sentence.tokens.entries()){
      if(indexes.has(i)){if(!replaced){tokens.push([actual.jp,type,actual.ro]);replaced=true}}
      else {replaced=false;tokens.push([t[0],t[1],readings?.[i]||t[2]])}
    }
    const sentence={...e.sentence,tokens,romaji:tokens.map(t=>t[2]||"").join(" ")};
    return {...e,sentence,matches:exampleMatches(tokens,new Set([actual.jp]))};
  }).filter(Boolean);
}

function searchFormExampleControl(word,form,owner,resolveExamples=null){
  let examples=null,index=0;
  const panel=el("div","search-form-example-panel");panel.hidden=true;
  const trigger=btn("Example",()=>{
    const wasOpen=!panel.hidden;
    if(!resolveExamples)closeSentenceVerbPanels(null,owner.closest(".word-search-dialog")||owner);
    for(const other of owner.querySelectorAll(".search-form-example-panel")){other.hidden=true;other._trigger.setAttribute("aria-expanded","false")}
    if(wasOpen)return;
    if(!examples){
      examples=resolveExamples?resolveExamples():searchFormExamples(word,form);
      const count=el("small","example-count");count.setAttribute("aria-live","polite");
      const area=el("div","search-form-example-sentence");
      function draw(){
        const e=examples[index];
        if(!e){count.textContent="";area.replaceChildren(para("No example is available for this form.","muted"));return}
        const tokens=formExampleTokens(e.sentence,form),matches=exampleMatches(tokens,new Set([form.jp]));
        count.textContent=(index+1)+" / "+examples.length;
        area.replaceChildren(sentenceLine({...e.sentence,tokens},matches,!resolveExamples),englishReveal(e.sentence.en));
      }
      const next=examples.length>1?btn("Next example",()=>{index=(index+1)%examples.length;draw()},"next-example"):null;
      panel.append(add(el("div","search-form-example-header"),count,next),area);draw();
    }
    panel.hidden=false;trigger.setAttribute("aria-expanded","true");
  },"example-trigger search-form-example-trigger");
  trigger.setAttribute("aria-expanded","false");trigger.setAttribute("aria-label","Examples for "+form.ro);
  panel._trigger=trigger;
  return [trigger,panel];
}

function searchWordDetail(word,container){
  if(dictionaryHead(word.jp)==="申す")container.append(para("Humble verb meaning “to say”. X to mōshimasu is a polite way to introduce yourself. The negative forms normally mean not saying something, rather than refusing to give your name.","muted"));
  if(word.usage)container.append(para(word.usage,"muted"));
  add(container,counterReferenceControl(word.jp,word.romaji,word));
  const variants=word.variantGroup?entries("words",lessons).filter(w=>w.variantGroup===word.variantGroup&&w.jp!==word.jp):[];
  if(variants.length){container.append(el("h3","","Related words"));for(const v of variants)container.append(add(el("div","search-related"),wordCard(v),el("span","",v.en)))}
  const forms=wordForms(word);
  if(forms.length){
    container.append(el("h3","","Forms"));
    for(const f of forms){
      const translation=el("span","search-form-english",searchFormEnglish(word,f));translation.lang="en";
      container.append(add(el("div","search-related search-form-row"),el("small","muted",f.label),studyToken(f.jp,word.type,f.ro),f.plain?el("small","muted search-form-casual",f.plain+" · "+f.plainJp):null,translation,...searchFormExampleControl(word,f,container)));
    }
  }
  const examples=vocabularyExamples(word);
  if(examples.length){
    let index=0;const area=el("div","search-example");
    function draw(){const e=examples[index];area.replaceChildren(sentenceLine(e.sentence,e.matches),para(e.sentence.en,""))}
    container.append(add(el("div","search-detail-title"),el("h3","","Example"),examples.length>1?btn("Next example",()=>{index=(index+1)%examples.length;draw()}):null),area);draw();
  }
  if(!container.childElementCount)container.append(para("No additional forms or examples in the lessons.","muted"));
}
// Follow the dictionary's lesson reference to its real study-material page.
let lessonSourceReturn=null;
function lessonSourceButton(word){
  const b=btn("Lesson "+titleId(word.lesson)+" ↗",event=>{
    event.stopPropagation();
    searchDialog?._openLessonSource?.(word);
  },"search-lesson-link");
  b.setAttribute("aria-label","Open study material for Lesson "+titleId(word.lesson)+" · "+word.romaji);
  return b;
}
function openLessonSource(word,searchState){
  if(!findLesson(word.lesson))return;
  lessonSourceReturn={...searchState,wordId:word.id||word.jp,wordReading:word.romaji,lesson:word.lesson,
    previousView:view,previousLesson:currentLesson,previousSearch:search,previousScroll:main.scrollTop,jump:true};
  // Do not change scope or reset the active study deck.
  currentLesson=Number(word.lesson);view="notes";main.scrollTop=0;render();
}
function revealLessonSource(){
  const state=lessonSourceReturn;
  if(!state||view!=="notes"||Number(currentLesson)!==Number(state.lesson))return;
  const target=Array.from(main.querySelectorAll(".vocabulary-word")).find(cell=>cell._sourceWordIds?.includes(state.wordId));
  if(!target)return;
  for(let section=target.parentNode;section&&section!==main;section=section.parentNode){
    if(section.classList?.contains("vocabulary-topic"))section.open=true;
  }
  target.classList.add("lesson-source-target");
  target.open=true;
  if(state.jump){
    state.jump=false;
    const scroll=()=>{
      if(view!=="notes"||lessonSourceReturn!==state||!target.isConnected)return;
      const back=main.querySelector(".study-material-back-bar");
      const offset=main.scrollTop+target.getBoundingClientRect().top-(back?.getBoundingClientRect().bottom||0)-10;
      main.scrollTop=Math.max(0,offset);
    };
    requestAnimationFrame(()=>requestAnimationFrame(scroll));
  }
}
function returnToLessonSearch(){
  const state=lessonSourceReturn;if(!state){nav("lesson");return}
  lessonSourceReturn=null;
  currentLesson=state.previousLesson;view=state.previousView;search=state.previousSearch;
  if(pdfURL&&view!=="reader"){URL.revokeObjectURL(pdfURL);pdfURL=""}
  render();main.scrollTop=state.previousScroll;
  openWordSearch(state);
}
function openWordSearch(restored=null){
  if(searchDialog)return;
  const dialog=el("dialog","word-search-dialog");dialog.setAttribute("aria-label","Search vocabulary");
  const titleRow=add(el("div","search-dialog-heading"),el("h2","","Search vocabulary"),btn("Close",()=>dialog.close(),"search-close"));
  const input=el("input","word-search-input");input.type="search";input.placeholder="Romaji, Japanese or English";input.setAttribute("aria-label","Search words");input.setAttribute("autocomplete","off");input.setAttribute("autocapitalize","off");input.setAttribute("spellcheck","false");
  const clear=btn("×",()=>{input.value="";draw();input.focus()},"search-clear");clear.setAttribute("aria-label","Clear search");clear.hidden=true;
  const field=add(el("div","search-field"),el("span","search-symbol"),input,clear);
  const status=el("p","search-status muted");status.setAttribute("role","status");
  const results=el("div","search-results");
  let visible=restored?.visible||40,opened=null,sourceDestination=null;
  function draw(){
    clear.hidden=!input.value;results.replaceChildren();opened=null;
    const query=input.value||"";
    if(!searchFold(query)){status.textContent=lessons.length?"All lessons · offline dictionary":"Lessons are still loading…";results.append(para("Try “ikimasu”, “おいしい” or “mother”.","search-hint muted"));return}
    if(!lessons.length){status.textContent="Lessons are still loading…";return}
    const hits=lookupWords(query),numberRef=numberSearchReference(query,hits);
    status.textContent=hits.length?hits.length+" matching "+(hits.length===1?"word":"words")+(numberRef?" · number reference":""):numberRef?"Number reference":"No matching words";
    if(numberRef)results.append(numberRef);
    if(!hits.length){if(!numberRef)results.append(para("Try a shorter word, a different spelling, or the English meaning.","search-hint muted"));return}
    for(const {word,form} of hits.slice(0,visible)){
      const detail=el("div","search-word-detail");detail.hidden=true;
      const button=btn("",()=>{
        closeSentenceVerbPanels(null,dialog);
        if(opened&&opened!==detail){opened.hidden=true;opened._button.setAttribute("aria-expanded","false")}
        const show=detail.hidden;detail.hidden=!show;button.setAttribute("aria-expanded",String(show));opened=show?detail:null;
        if(show&&!detail.childElementCount)searchWordDetail(word,detail);
      },"search-word-button");detail._button=button;button.setAttribute("aria-expanded","false");
      const jp=el("span","search-japanese",word.jp);jp.lang="ja";
      const romaji=el("strong","search-romaji",word.romaji);romaji.lang="ja-Latn";
      button.append(add(el("span","search-result-main"),romaji,jp,el("span","search-meaning",word.en),form?el("small","search-match-form","Matched form: "+form.ro):null),el("span","search-chevron","›"));
      const lessonLink=lessonSourceButton(word);
      button.setAttribute("aria-label","Show details for "+word.romaji);
      detail._wordId=word.id||word.jp;
      results.append(add(el("article","search-result"),add(el("div","search-result-heading"),button,lessonLink),detail));
    }
    if(hits.length>visible)results.append(btn("Show more results",()=>{visible+=40;draw()},"full"));
  }
  searchDialog=dialog;searchRefresh=draw;updateNavigation();
  input.addEventListener("input",()=>{visible=40;results.scrollTop=0;draw()});
  dialog._openLessonSource=word=>{
    if(!findLesson(word.lesson))return;
    sourceDestination={word,state:{query:input.value,visible,openedId:opened?._wordId,resultScroll:results.scrollTop}};
    dialog.close();
  };
  dialog.addEventListener("close",()=>{
    dialog.remove();searchDialog=null;searchRefresh=null;updateNavigation();
    if(sourceDestination){openLessonSource(sourceDestination.word,sourceDestination.state);return}
    if(reloadPending)offerUpdate();
  });
  dialog.append(add(el("div","search-dialog-top"),titleRow,field,status),results);
  document.body.append(dialog);
  if(restored)input.value=restored.query||"";
  draw();dialog.showModal();
  if(restored){
    const previous=Array.from(results.querySelectorAll(".search-word-detail")).find(detail=>detail._wordId===restored.openedId);
    if(previous)previous._button.click();
    results.scrollTop=restored.resultScroll||0;
  }else input.focus();
}
function lessonLibrary(){header("Lessons","Choose a lesson to study.");if(!lessons.length){main.append(card(para("No lessons available on this device yet."),btn("Retry download",()=>syncLessons(true),"primary full"),btn("Import lesson pack",()=>fileInput.click(),"full")));return}if(lessons.length){
    main.append(dailyStudyCard());
    const openVocabulary=btn("",()=>{chooseScope("all");nav("words")},"primary full vocabulary-library-button");
    const chevron=el("span","vocabulary-library-chevron","›");
    chevron.setAttribute("aria-hidden","true");
    openVocabulary.append(add(el("span"),el("strong","","Browse vocabulary"),el("small","","All lessons")),chevron);
    main.append(openVocabulary);
  }for(let l of lessons){let p=progress([l]),b=btn("",()=>launchLesson(l.id,"lesson"),"menu-item");b.append(el("span","num",titleId(l.id)),add(el("span","grow"),el("strong","",l.title),el("small","",p.learned+"/"+p.words+" words · "+p.sentences+" sentences")),el("span","menu-chevron","›"));main.append(b)}}
// A single learning path per lesson. The original tools are still available separately.
const guidedSteps=[
  {name:"Vocabulary",view:"words",stage:0},{name:"Grammar",view:"grammar",stage:0},
  {name:"Example sentences",view:"sentences",stage:0},{name:"Practice",view:"interactive",stage:1},
  {name:"Lesson Test",view:"interactive",stage:2}
];
let guidedLessons=load("nb.guidedLessons",{})||{},guidedActive=null;
if(typeof guidedLessons!=="object"||Array.isArray(guidedLessons))guidedLessons={};
function guidedState(id){
  const state=guidedLessons[id];return state&&Number.isInteger(state.step)&&state.step>=0&&state.step<=guidedSteps.length?state:null;
}
function saveGuided(id,state){
  guidedLessons[id]=state;
  if(!save("nb.guidedLessons",guidedLessons))notice="Learning step could not be saved on this device.";
}
function guidedOnScreen(){
  return guidedActive&&guidedSteps[guidedActive.step]?.view===view&&Number(currentLesson)===guidedActive.id&&
    (view!=="interactive"||interactiveSession?.mode===(guidedActive.step===3?"lesson-practice":"exam"));
}
function rememberGuidedRound(){
  if(!guidedOnScreen()||view!=="interactive")return;
  const {id,step}=guidedActive,state=guidedState(id);
  if(state?.step===step&&interactiveSession)saveGuided(id,{step,round:interactiveSession});
}
function validGuidedRound(round,step,id){
  const mode=step===3?"lesson-practice":"exam";
  return round?.mode===mode&&Array.isArray(round.queue)&&round.queue.length>0&&round.queue.length<=15&&
    round.queue.every(q=>q?.lesson===id&&typeof q.recordKey==="string")&&Array.isArray(round.pool)&&
    Number.isInteger(round.index)&&round.index>=0&&round.index<=round.queue.length&&
    Number.isInteger(round.answered)&&Number.isInteger(round.correct)&&Number.isInteger(round.skipped)&&
    round.correct>=0&&round.correct<=round.answered&&round.answered+round.skipped<=round.queue.length&&
    (round.index===round.queue.length||round.current&&Array.isArray(round.current.chosen)&&Array.isArray(round.current.options));
}
function startGuidedLesson(id,step=null){
  id=Number(id);if(!findLesson(id))return;
  const previous=guidedState(id);
  if(step===null)step=previous?.step??0;
  if(step===guidedSteps.length)step=0;
  if(!guidedSteps[step])return;
  const round=previous?.step===step?previous.round:null;
  saveGuided(id,{step,...(round?{round}:{})});guidedActive={id,step};
  currentLesson=id;save("nb.currentLesson",id);chooseScope(id);blankScope="only:"+id;save("nb.blankScope",blankScope);
  lessonSourceReturn=null;view=guidedSteps[step].view;grammarTab="lesson";main.scrollTop=0;
  if(view==="interactive"){
    interactiveScope=String(id);interactiveBack="lesson";interactiveTransform=null;
    if(step===4)examLesson=id;
    if(validGuidedRound(round,step,id)){
      interactiveSession=round;render();
    }else startInteractive(step===3?"lesson-practice":"exam");
  }else render();
}
function nextGuidedStep(){
  if(!guidedOnScreen())return;
  const {id,step}=guidedActive;
  if(step===3||step===4){
    if(!interactiveSession?.queue.length||interactiveSession.index<interactiveSession.queue.length)return;
  }
  saveGuided(id,{step:step+1});
  if(step===guidedSteps.length-1){guidedActive=null;interactiveSession=null;nav("lesson");return}
  startGuidedLesson(id,step+1);
}
function guidedStepButton(){
  const {step}=guidedActive;
  const text=step===guidedSteps.length-1?"Finish lesson":"Next: "+guidedSteps[step+1].name;
  return btn(text+" →",nextGuidedStep,"primary guided-next");
}
function appendGuidedControls(){
  if(!guidedOnScreen())return;
  const {step}=guidedActive,back=main.querySelector(".study-material-back-bar");
  if(back){
    back.classList.add("guided-step-bar");
    const caption=el("small","guided-step-label","Step "+(step+1)+" / "+guidedSteps.length+" · "+guidedSteps[step].name);
    const top=add(el("div","guided-step-info"),caption,bar(step,guidedSteps.length));
    back.append(top);
    if(step<3)back.append(guidedStepButton());
  }
  if(step<3)main.append(add(el("div","guided-end"),guidedStepButton()));
  rememberGuidedRound();
}
function lessonStage(title,description,icon,completed,children){
  const detail=el("details","lesson-stage");
  const heading=el("summary","lesson-stage-heading");
  heading.append(el("span","lesson-stage-icon",completed?"✓":icon),add(el("span","lesson-stage-copy"),el("strong","",title),el("small","muted",description)),el("span","lesson-stage-chevron","›"));
  detail.append(heading,add(el("div","lesson-stage-options"),...children));
  return detail;
}
function lessonPage(){
  const l=findLesson(currentLesson);if(!l){lessonLibrary();return}
  main.append(add(el("div","study-material-back-bar"),btn("← Back",()=>nav("lessons"),"study-material-back")));
  header("Lesson "+titleId(l.id),l.title);
  const p=progress([l]),state=guidedState(l.id),step=state?.step??0,done=step===guidedSteps.length;
  main.append(add(el("section","lesson-overview-progress"),row(el("small","muted",p.learned+" / "+p.words+" words learned"),el("small","muted",step+" / "+guidedSteps.length+" steps")),bar(p.learned,p.words)));
  const cta=btn("",()=>startGuidedLesson(l.id),"lesson-start");
  cta.append(el("span","lesson-start-icon",done?"↻":"▶"),add(el("span","lesson-start-copy"),el("strong","",done?"Study again":state?"Continue learning":"Start learning"),el("small","",done?"All steps completed":state?"Step "+(step+1)+" · "+guidedSteps[step].name:"Vocabulary → Grammar → Practice")),el("span","lesson-start-chevron","›"));
  main.append(cta);
  const link=(title,description,action)=>menuItem(title,description,action);
  const open=to=>()=>launchLesson(l.id,to);
  const stages=el("div","lesson-stages");
  stages.append(
    lessonStage("1. Learn","Vocabulary · Grammar · Sentences","▤",step>=3,[
      link("Vocabulary","Words and related forms",open("words")),
      link("Grammar","Lesson rules and particles",open("grammar")),
      link("Example sentences","Read sentences in context",open("sentences")),
      link("Study material","Full lesson notes and original PDF",open("notes"))
    ]),
    lessonStage("2. Practice","Flashcards · Builder · Exercises","▦",step>=4,[
      link("Interactive practice","Sentence Builder and grammar",()=>openInteractive(l.id,"lesson")),
      link("Flashcards & quiz","Recall words and sentences",open("practice")),
      link("Fill in the blanks","Complete sentences",open("blanks"))
    ])
  );
  const exam=btn("",()=>startExam(l.id),"lesson-stage lesson-stage-direct");
  exam.append(el("span","lesson-stage-icon",done?"✓":"☆"),add(el("span","lesson-stage-copy"),el("strong","","3. Lesson Test"),el("small","muted",examDescription(l.id))),el("span","lesson-stage-chevron","›"));
  stages.append(exam);
  main.append(stages,btn((l.pdf||l.pdfPath)?"Original PDF ↗":"Attach original PDF",()=>l.pdf||l.pdfPath?openReader(l.id):launchLesson(l.id,"notes"),"lesson-pdf-link full"));
}

function notesPage(){let l=findLesson(currentLesson);if(!l){lessonLibrary();return}header("Lesson "+titleId(l.id)+" · Study material",l.title);const source=lessonSourceReturn&&Number(lessonSourceReturn.lesson)===l.id;main.append(add(el("div","study-material-back-bar"),btn(source?"← Search":"← Back",()=>source?returnToLessonSearch():nav("lesson"),"study-material-back")));if(l.pdf||l.pdfPath)main.append(btn("Open original PDF",()=>openReader(l.id),"primary full"));else main.append(card(para("Original PDF not attached. Read the interactive lesson notes below.","muted"),btn("Attach original PDF",()=>{pdfTarget=l.id;pdfInput.click()},"full")));appendIntroductionPractice(l);main.append(el("h2","","Vocabulary"));const words=entries("words",[l]);
vocabularyGroups(main,words,false,true,l.id);main.append(assessmentSection("Example sentences",l.sentences.map(s=>sentenceAssessmentItem(s,l.id)),assessedSentenceCard));
  appendLessonPractice(l);
  if(source)revealLessonSource();
}
function appendIntroductionPractice(lesson){
  const practice=lesson.introductionPractice;
  if(!Array.isArray(practice?.sentences)||!practice.sentences.length)return;
  const section=add(el("section"),el("h2","","Introduce yourself"));
  if(practice.note)section.append(para(practice.note,"muted"));
  for(const [title,sentences] of [
    ["Model introduction",practice.sentences],
    ["Other ways to introduce yourself",practice.alternatives],
    ["Questions you may hear",practice.questions]
  ]){
    if(!Array.isArray(sentences)||!sentences.length)continue;
    section.append(el("h3","",title));
    for(const sentence of sentences){
      section.append(card(sentenceLine(sentence),englishReveal(sentence.en)));
    }
  }
  main.append(section);
}
function appendLessonPractice(lesson){
  if(Array.isArray(lesson.questionsAndAnswers)&&lesson.questionsAndAnswers.length){
    const items=lesson.questionsAndAnswers.map(({question,answer},i)=>({question,answer,resultKey:assessmentKey("qa",lesson.id,question.id||sentenceText(question)+"-"+i)}));
    main.append(assessmentSection("Questions & answers",items,(item,onChange)=>{
      const reveal=add(el("details","study-answer"),el("summary","","Show answer"),sentenceLine(item.answer),englishReveal(item.answer.en));
      return card(sentenceLine(item.question),englishReveal(item.question.en),reveal,assessmentButtons(item,onChange));
    }));
  }
  if(Array.isArray(lesson.exercises)&&lesson.exercises.length){
    const sentences=new Map(lesson.sentences.map(sentence=>[sentenceText(sentence),sentence]));
    const items=lesson.exercises.map(({id,prompt,answer},i)=>({prompt,answer,resultKey:assessmentKey("exercise",lesson.id,id||prompt+"|"+answer.jp+"|"+i)}));
    main.append(assessmentSection("Exercises",items,(item,onChange)=>{
      const sentence=Array.isArray(item.answer.tokens)?item.answer:sentences.get(item.answer.jp);
      const solution=sentence?sentenceLine(sentence):add(el("div","sentence-text"),para(prefs.romaji?item.answer.romaji:item.answer.jp));
      const reveal=add(el("details","study-answer"),el("summary","","Show answer"),solution);
      return card(para(item.prompt),reveal,assessmentButtons(item,onChange));
    }));
  }
}
const lessonGrammar={
  1:[
    ["Introducing yourself","Use your name followed by desu. Use hajimemashite when meeting someone for the first time.","Hajimemashite.","Yaruda desu."],
    ["Asking someone’s name","Wa introduces the topic. Nan means “what”, and ka marks the polite question.","Onamae wa nan desu ka?"],
    ["Yes and no answers","Start with hai for yes or iie for no. After iie, you can give the correct information.","Gakusei desu ka?","Iie, kaishain desu."]
  ],
  2:[
    ["Country, nationality and language","Use the country name on its own for the place. Add -jin for nationality or -go for a language.","Okuni wa dochira desu ka?","Amerika desu.","Watashi wa Amerika-jin desu."],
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
    ["Saying where you are from and where you live","Use place + shusshin desu for where you are from and place + ni sunde imasu for where you live now.","Goshusshin wa dochira desu ka?","Amerika shusshin desu.","Moriya ni sunde imasu."],
    ["Talking about how long you’ve studied","Put the duration before the activity. Use the te-form + imasu for an activity that is ongoing. Rok-kagetsu means six months.","Rok-kagetsu Nihongo o benkyō shite imasu."]
  ],
  18:[
    ["Talking about what you like","Use ga to mark what you like, followed by suki desu. O-suki desu ka is a more respectful way to ask about someone’s preferences.","Sakana ga suki desu ka?","Supōtsu ga suki desu.","Sakana ga osuki desu ka?"],
    ["Softening a negative with amari","Use amari with a negative form to say “not very” or “not much”. Use ja arimasen after suki or kirei. With ii, use yoku arimasen.","Supōtsu ga amari suki ja arimasen.","Amari kirei ja arimasen.","Amari yoku arimasen.","Amari oishiku arimasen."],
    ["Talking about past preferences","Use suki deshita for “liked” and suki ja arimasen deshita for “did not like”. Kodomo no toki means “when I or you were a child”, depending on context.","Kodomo no toki, sakana ga suki deshita ka?","Suki deshita.","Suki ja arimasen deshita."],
    ["Reviewing birthdays and age","Ask about a birthday with otanjōbi wa itsu desu ka. Answer with the month and day, followed by desu. Oikutsu is a polite way to ask someone’s age.","Otanjōbi wa itsu desu ka?","San-gatsu itsuka desu.","Jū-gatsu kokonoka desu.","Oikutsu desu ka?"]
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
  const example=el("div","cardline particle-example sentence-line");
  for(const [jp,type,ro,role=labels[type]] of tokens){
    const item=el("span","particle-example-word");
    item.append(studyToken(jp,type,ro),el("small","muted",role));
    example.append(item);
  }
  return example;
}
function grammarExample(example){
  return sentenceLine(example);
}
function grammarPage(){
  const lesson=findLesson(currentLesson)||lessons[0];
  if(!lesson){header("Grammar","Open a lesson first.");return}
  main.append(add(el("div","study-material-back-bar"),btn("← Back",()=>launchLesson(lesson.id,"lesson"),"study-material-back")));
  header("Grammar · Lesson "+titleId(lesson.id),lesson.title);
  if(!guidedOnScreen())main.append(actions(...[["lesson","Lesson grammar"],["particles","Particles"],["verbs","Verb trainer"]]
    .map(([tab,title])=>btn(title,()=>{grammarTab=tab;render()},grammarTab===tab?"selected":""))));

  const byRomaji=new Map(lesson.sentences.map(example=>[normalize(example.romaji),example]));
  const topics=(lessonGrammar[lesson.id]||[]).map(([title,rule,...readings])=>({
    title,rule,examples:readings.map(reading=>byRomaji.get(normalize(reading))).filter(Boolean)
  })).filter(topic=>topic.examples.length);

  if(grammarTab==="lesson"){
    appendIntroductionPractice(lesson);
    if(Array.isArray(lesson.grammar)&&lesson.grammar.length){
      for(const {title,explanation} of lesson.grammar)main.append(card(el("h3","",title),para(explanation)));
      const reading=lesson.readingFocus;
      if(reading){
        main.append(card(el("h3","",reading.title),para(reading.jp,"sentence-text"),
          prefs.romaji?para(reading.romaji,"sentence-text"):null,para(reading.explanation)));
      }
      return;
    }
    for(const {title,rule,examples} of topics){
      const panel=card(el("h3","",title),para(rule,"muted"));
      for(const example of examples)panel.append(grammarExample(example),englishReveal(example.en));
      main.append(panel);
    }
    if(!topics.length){
      const examples=lesson.sentences.slice(0,4);
      for(const example of examples)main.append(card(sentenceLine(example),englishReveal(example.en)));
      if(!examples.length)main.append(para("No grammar examples are available for this lesson."));
    }
    return;
  }
  if(grammarTab==="particles"){
    const examples=[...topics.flatMap(topic=>topic.examples),...lesson.sentences];
    let shown=0;
    for(const [jp,ro,title,rule] of particleGuide){
      const example=examples.find(sentence=>sentence.tokens.some(t=>t[0]===jp&&t[1]==="part"));
      if(!example)continue;
      main.append(card(row(studyToken(jp,"part",ro),el("strong","",title)),para(rule,"muted"),grammarExample(example),englishReveal(example.en)));
      shown++;
    }
    if(!shown)main.append(para("No particle examples are available for this lesson."));
    return;
  }
  grammarVerbTrainer(lesson);
}
const trainerExamples={
  "申します":{prefix:[["私","noun","watashi"],["から","part","kara"]],translations:{4:"I'll speak first."}},
  "参ります":{prefix:[["会場","noun","kaijō"],["へ","part","e"]],translations:{4:"Let's go to the venue."}},
  "いただきます":{prefix:[["お茶","noun","ocha"],["を","part","o"]],translations:{4:"Let's have some tea."}},
  "あります":{prefix:[["机の上に","phrase","tsukue no ue ni"],["本","noun","hon"],["が","part","ga"]],translations:["There is a book on the desk.","There is no book on the desk.","There was a book on the desk.","There was no book on the desk."]},
  "続きます":{prefix:[["雨","noun","ame"],["が","part","ga"]],translations:["The rain will continue.","The rain won't continue.","The rain continued.","The rain didn't continue."]},
  "いらっしゃいます":{prefix:[["先生","noun","sensei"],["が","part","ga"],["教室","noun","kyōshitsu"],["に","part","ni"]],translations:["The teacher is in the classroom.","The teacher isn't in the classroom.","The teacher was in the classroom.","The teacher wasn't in the classroom."]},
  "会社へ行きます":{translations:["I'll go to work tomorrow.","I won't go to work tomorrow.","I went to work yesterday.","I didn't go to work yesterday.","Let's go to work again."]},
  "家へ来ます":{translations:["I'll come to your house tomorrow.","I won't come to your house tomorrow.","I came to your house yesterday.","I didn't come to your house yesterday.","Let's come to this house again."]},
  "家に帰ります":{translations:["I'll go home tomorrow.","I won't go home tomorrow.","I went home yesterday.","I didn't go home yesterday.","Let's go home again."]},
  "召し上がります":{prefix:[["先生","noun","sensei"],["は","part","wa"],["寿司","noun","sushi"],["を","part","o"]],translations:["The teacher will eat sushi.","The teacher won't eat sushi.","The teacher ate sushi.","The teacher didn't eat sushi."]},
  "合います":{prefix:[["この靴","noun","kono kutsu"],["は","part","wa"],["足","noun","ashi"],["に","part","ni"]],translations:["These shoes fit me.","These shoes don't fit me.","These shoes fit me before.","These shoes didn't fit me."]},
  "曇っています":{prefix:[["空","noun","sora"],["は","part","wa"]],translations:["The sky is cloudy.","The sky isn't cloudy.","The sky was cloudy.","The sky wasn't cloudy."]},
  "勉強しています":{prefix:[["日本語","noun","nihongo"],["を","part","o"]],translations:["I'm studying Japanese.","I'm not studying Japanese.","I was studying Japanese.","I wasn't studying Japanese."]},
  "住んでいます":{prefix:[["守谷","noun","Moriya"],["に","part","ni"]],translations:["I live in Moriya.","I don't live in Moriya.","I used to live in Moriya.","I wasn't living in Moriya."]}
};
const trainerWithoutSuggestion=new Set(["あります","続きます","いらっしゃいます","召し上がります","合います","分かります","曇っています","勉強しています","住んでいます"]);
const trainerTimePrefixes=[
  ["明日","time","ashita"],["明日","time","ashita"],
  ["昨日","time","kinō"],["昨日","time","kinō"],["また","adv","mata"]
];
function trainerPracticeExample(word,form,index){
  const practice=trainerExamples[word.polite];
  const en=practice?.translations[index];
  if(!en)return null;
  const tokens=[...(practice.prefix??[trainerTimePrefixes[index]]),[form.jp,word.type,form.ro]];
  return {tokens,romaji:tokens.map(token=>token[2]).join(" "),en};
}
function trainerFormExamples(word,form,index){
  const examples=vocabularyExamples(word,form);
  if(examples.length>=5)return examples;
  const practice=practiceFormExample(word,form)??trainerPracticeExample(word,form,index);
  if(!practice)return examples;
  const keys=new Set(examples.map(({sentence})=>sentenceText(sentence)));
  function addExample(tokens,en){
    const sentence={tokens,romaji:tokens.map(token=>token[2]).join(" "),en};
    const key=sentenceText(sentence);
    if(keys.has(key))return;
    keys.add(key);
    examples.push({sentence,matches:exampleMatches(tokens,new Set([form.jp]))});
  }
  addExample(practice.tokens,practice.en);
  const replacesTime=practice.tokens.length===2&&trainerTimePrefixes.includes(practice.tokens[0]);
  const times=form.label.startsWith("Past")?
    [["昨日","kinō","Yesterday"],["先週","senshū","Last week"],["今朝","kesa","This morning"],["先月","sengetsu","Last month"],["昨夜","sakuya","Last night"]]:
    form.label==="Suggestion"||replacesTime?
      [["今日","kyō","Today"],["明日","ashita","Tomorrow"],["来週","raishū","Next week"],["あとで","ato de","Later"],["今度","kondo","Next time"]]:
      [["今日","kyō","Today"],["普段","fudan","Usually"],["今週","konshū","This week"],["今月","kongetsu","This month"],["最近","saikin","These days"]];
  const tokens=replacesTime?practice.tokens.slice(1):practice.tokens;
  const baseTranslation=replacesTime?practice.en.replace(/\s+(?:yesterday|tomorrow|again)\.$/,"."):practice.en;
  const en=baseTranslation.replace(/^(The|There|Let's)\b/,word=>word.toLowerCase());
  for(const [jp,ro,time] of times){
    if(examples.length>=5)break;
    addExample([[jp,"time",ro],...tokens],time+", "+en);
  }
  return examples;
}
function trainerExamplePanel(examples){
  if(!examples.length)return null;
  let index=0;
  const example=el("div","trainer-example word-example");
  const display=el("div","trainer-example-text");
  const count=el("small","muted");
  count.setAttribute("aria-live","polite");
  const controls=examples.length>1?actions(btn("Next example",()=>{
    index=(index+1)%examples.length;
    update();
  }),count):null;
  function update(){
    const {sentence,matches}=examples[index];
    display.replaceChildren(sentenceLine(sentence,matches),englishReveal(sentence.en));
    count.textContent=(index+1)+" / "+examples.length;
  }
  update();
  return add(example,display,controls);
}
function grammarVerbTrainer(lesson){
  const verbs=new Map();
  function addVerb(jp,ro,type){
    if(["verb","suruverb"].includes(type)&&jp.endsWith("ます")&&ro?.endsWith("masu")&&!ro.includes("/")){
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
  const word={jp:verb.jp,polite:verb.jp,romaji:verb.ro,type:verb.type,lesson:lesson.id};
  for(const [index,form] of politeVerbForms(verb.jp,verb.ro).entries()){
    if(form.label==="Suggestion"&&trainerWithoutSuggestion.has(verb.jp))continue;
    const {label,jp,ro}=form;
    const panel=card(el("small","",label),studyToken(jp,verb.type,ro));
    const example=trainerExamplePanel(trainerFormExamples(word,form,index));
    if(example)panel.append(example);
    main.append(panel);
  }
}
function dueWords(){let now=Date.now();return entries("words",lessons).filter(w=>!reviewRecords[key(w)]||reviewRecords[key(w)].due<=now).sort((a,b)=>(reviewRecords[key(a)]?.due||0)-(reviewRecords[key(b)]?.due||0))}
function finishVocabularyReview(){reviewStarted=false;reviewSession=[];reviewIndex=0;reviewReveal=false;nav("progress")}
function reviewPage(){
  if(!reviewStarted){view="progress";render();return}
  main.append(add(el("div","study-material-back-bar"),btn("← Progress",()=>nav("progress"),"study-material-back")));
  header("Vocabulary review","Review a small batch of words.");
  const w=reviewSession[reviewIndex];
  if(!w){main.append(card(el("h2","","Review complete"),para(reviewIndex+" words reviewed"),btn("Back to Progress",finishVocabularyReview,"primary full")));return}
  main.append(para((reviewIndex+1)+" / "+reviewSession.length,"muted"),bar(reviewIndex,reviewSession.length));
  const box=card(wordCard(w));
  if(!reviewReveal)box.append(btn("Reveal meaning",()=>{reviewReveal=true;render()},"primary full"));
  else{
    box.append(el("h2","",w.en));
    const g=el("div","grid");
    for(const [name,days] of [["Again",0.007],["Hard",1],["Good",3],["Easy",7]])g.append(btn(name,()=>{
      const prev=reviewRecords[key(w)]?.interval||0;
      const interval=name==="Again"?days:Math.max(days,prev*(name==="Easy"?2.5:name==="Good"?1.8:1.2));
      reviewRecords[key(w)]={due:Date.now()+interval*86400000,interval};save("nb.reviewRecords",reviewRecords);
      reviewIndex++;reviewReveal=false;render();
    }));
    box.append(g);
  }
  main.append(box,btn("End session",finishVocabularyReview));
}
// Offline interactive practice, using the same lesson data and progress records.
const interactiveLabels={"lesson-practice":"Lesson Practice",daily:"Today's Study",smart:"Smart Review","real-life":"Real-life Conversation",builder:"Sentence Builder",cloze:"Fill in the blanks",transform:"Change the sentence",conversation:"Conversation Practice",word:"Vocabulary",compare:"Grammar Comparison",pairs:"Match the Pairs",mistake:"Find the Mistake",simulator:"Conversation Simulator",exam:"Lesson Exam","exam-word":"Vocabulary"};
let interactiveScope=load("nb.interactiveScope","all"),interactiveBack="lessons",interactiveSession=null,interactiveTransform=null;
const interactiveRecords=load("nb.interactiveRecords",{})||{};
const interactiveStats=load("nb.interactiveStats",{})||{};
const interactiveDate=()=>{const d=new Date;return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")};
function interactiveLessons(scope=interactiveScope){return scope==="all"?lessons:lessons.filter(l=>String(l.id)===String(scope))}
function interactiveTokens(s){
  if(!Array.isArray(s?.tokens)||!s.tokens.length||typeof s.en!=="string")return null;
  let readings;try{readings=sentenceReadings(s)}catch{return null}
  if(!readings||readings.length!==s.tokens.length||readings.some(r=>!r?.trim()))return null;
  return s.tokens.map(([jp,type],i)=>[jp,type,readings[i]]);
}
// Original, beginner-friendly dialogues for practical situations. Every line is
// represented as aligned Japanese, type and rōmaji tokens (no audio required).
const sceneNames={work:"At work",restaurant:"Restaurant",shopping:"Shopping",travel:"Getting around",home:"Family & home",introduction:"Meeting people"};
const sceneData=[
["work",9,"今日~time~kyō|会社~noun~kaisha|で~part~de|仕事~suru~shigoto|を~part~o|します~verb~shimasu|か~part~ka","Are you working at the office today?","はい~phrase~hai|会社~noun~kaisha|で~part~de|仕事~suru~shigoto|を~part~o|します~verb~shimasu","Yes, I will work at the office."],
["work",5,"明日~time~ashita|どこ~noun~doko|へ~part~e|行きます~verb~ikimasu|か~part~ka","Where are you going tomorrow?","明日~time~ashita|工場~noun~kōjō|へ~part~e|行きます~verb~ikimasu","I will go to the factory tomorrow."],
["work",20,"今日~time~kyō|何~noun~nani|を~part~o|します~verb~shimasu|か~part~ka","What will you do today?","モーター~noun~mōtā|を~part~o|組み立てます~verb~kumitatemasu","I will assemble a motor."],
["work",20,"昨日~time~kinō|何~noun~nani|を~part~o|しました~verb~shimashita|か~part~ka","What did you do yesterday?","ファン~noun~fan|を~part~o|分解しました~suruverb~bunkai shimashita","I disassembled a fan."],
["work",14,"日本語~noun~nihongo|が~part~ga|わかります~verb~wakarimasu|か~part~ka","Do you understand Japanese?","少し~adv~sukoshi|わかります~verb~wakarimasu","I understand a little."],
["work",20,"この~phrase~kono|部品~noun~buhin|は~part~wa|大きい~adj~ōkii|です~end~desu|か~part~ka","Is this part large?","いいえ~phrase~iie|小さい~adj~chiisai|です~end~desu","No, it is small."],
["restaurant",7,"何~noun~nani|を~part~o|食べます~verb~tabemasu|か~part~ka","What will you eat?","ラーメン~noun~rāmen|を~part~o|食べます~verb~tabemasu","I will eat ramen."],
["restaurant",9,"何~noun~nani|を~part~o|飲みます~verb~nomimasu|か~part~ka","What will you drink?","お茶~noun~ocha|を~part~o|飲みます~verb~nomimasu","I will drink tea."],
["restaurant",11,"この~phrase~kono|料理~noun~ryōri|は~part~wa|どう~adv~dō|です~end~desu|か~part~ka","How is this dish?","とても~adv~totemo|おいしい~adj~oishii|です~end~desu","It is very tasty."],
["restaurant",12,"何~noun~nani|が~part~ga|好き~na~suki|です~end~desu|か~part~ka","What do you like?","寿司~noun~sushi|が~part~ga|好き~na~suki|です~end~desu","I like sushi."],
["restaurant",20,"肉~noun~niku|を~part~o|食べます~verb~tabemasu|か~part~ka","Will you eat meat?","いいえ~phrase~iie|魚~noun~sakana|を~part~o|食べます~verb~tabemasu","No, I will eat fish."],
["restaurant",20,"この~phrase~kono|料理~noun~ryōri|は~part~wa|辛い~adj~karai|です~end~desu|か~part~ka","Is this dish spicy?","あまり~adv~amari|辛くない~adj~karakunai|です~end~desu","It is not very spicy."],
["shopping",10,"何~noun~nani|を~part~o|買います~verb~kaimasu|か~part~ka","What will you buy?","牛乳~noun~gyūnyū|を~part~o|買います~verb~kaimasu","I will buy milk."],
["shopping",10,"この~phrase~kono|かばん~noun~kaban|は~part~wa|高い~adj~takai|です~end~desu|か~part~ka","Is this bag expensive?","いいえ~phrase~iie|安い~adj~yasui|です~end~desu","No, it is cheap."],
["shopping",12,"どんな~phrase~donna|靴~noun~kutsu|が~part~ga|好き~na~suki|です~end~desu|か~part~ka","What kind of shoes do you like?","白い~adj~shiroi|靴~noun~kutsu|が~part~ga|好き~na~suki|です~end~desu","I like white shoes."],
["shopping",10,"昨日~time~kinō|服~noun~fuku|を~part~o|買いました~verb~kaimashita|か~part~ka","Did you buy clothes yesterday?","いいえ~phrase~iie|買いませんでした~verb~kaimasen deshita","No, I did not buy any."],
["shopping",20,"この~phrase~kono|傘~noun~kasa|を~part~o|買います~verb~kaimasu|か~part~ka","Will you buy this umbrella?","安ければ~adj~yasukereba|買います~verb~kaimasu","If it is cheap, I will buy it."],
["travel",5,"どこ~noun~doko|へ~part~e|行きます~verb~ikimasu|か~part~ka","Where are you going?","駅~noun~eki|へ~part~e|行きます~verb~ikimasu","I am going to the station."],
["travel",5,"昨日~time~kinō|どこ~noun~doko|へ~part~e|行きました~verb~ikimashita|か~part~ka","Where did you go yesterday?","東京~noun~Tōkyō|へ~part~e|行きました~verb~ikimashita","I went to Tokyo."],
["travel",6,"明日~time~ashita|ここ~noun~koko|へ~part~e|来ます~verb~kimasu|か~part~ka","Will you come here tomorrow?","いいえ~phrase~iie|来ません~verb~kimasen","No, I will not come."],
["travel",9,"どこ~noun~doko|で~part~de|昼ご飯~noun~hirugohan|を~part~o|食べます~verb~tabemasu|か~part~ka","Where will you have lunch?","駅~noun~eki|で~part~de|食べます~verb~tabemasu","I will eat at the station."],
["travel",4,"お手洗い~noun~otearai|は~part~wa|どこ~noun~doko|です~end~desu|か~part~ka","Where is the restroom?","あそこ~noun~asoko|です~end~desu","It is over there."],
["home",3,"今日~time~kyō|元気~na~genki|です~end~desu|か~part~ka","Are you well today?","はい~phrase~hai|元気~na~genki|です~end~desu","Yes, I am well."],
["home",7,"朝ご飯~noun~asagohan|を~part~o|食べました~verb~tabemashita|か~part~ka","Did you eat breakfast?","はい~phrase~hai|食べました~verb~tabemashita","Yes, I did."],
["home",15,"家族~noun~kazoku|は~part~wa|何人~time~nan-nin|です~end~desu|か~part~ka","How many people are in your family?","四人~time~yo-nin|です~end~desu","There are four people."],
["home",12,"お子さん~noun~okosan|は~part~wa|何~noun~nani|が~part~ga|好き~na~suki|です~end~desu|か~part~ka","What does your child like?","アイスクリーム~noun~aisukurīmu|が~part~ga|好き~na~suki|です~end~desu","My child likes ice cream."],
["home",14,"今日~time~kyō|の~part~no|天気~noun~tenki|は~part~wa|どう~adv~dō|です~end~desu|か~part~ka","How is the weather today?","とても~adv~totemo|寒い~adj~samui|です~end~desu","It is very cold."],
["introduction",1,"お名前~noun~onamae|は~part~wa|何~noun~nan|です~end~desu|か~part~ka","What is your name?","田中~noun~Tanaka|と~part~to|申します~verb~mōshimasu","My name is Tanaka."],
["introduction",2,"お国~noun~okuni|は~part~wa|どちら~noun~dochira|です~end~desu|か~part~ka","Which country are you from?","アメリカ~noun~Amerika|です~end~desu","I am from the United States."],
["introduction",17,"どこ~noun~doko|出身~noun~shusshin|です~end~desu|か~part~ka","Where are you from?","大阪~noun~Ōsaka|出身~noun~shusshin|です~end~desu","I am from Osaka."],
["introduction",17,"どこ~noun~doko|に~part~ni|住んでいます~verb~sunde imasu|か~part~ka","Where do you live?","日本~noun~Nihon|に~part~ni|住んでいます~verb~sunde imasu","I live in Japan."],
["introduction",18,"日本語~noun~nihongo|を~part~o|話します~verb~hanashimasu|か~part~ka","Do you speak Japanese?","あまり~adv~amari|話しません~verb~hanashimasen","I do not speak it much."],
["introduction",12,"スポーツ~noun~supōtsu|が~part~ga|好き~na~suki|です~end~desu|か~part~ka","Do you like sports?","はい~phrase~hai|サッカー~noun~sakkā|が~part~ga|好き~na~suki|です~end~desu","Yes, I like football."]
];
function sceneSentence(data,en){const tokens=data.split("|").map(x=>x.split("~"));return {tokens,romaji:tokens.map(x=>x[2]).join(" "),jp:tokens.map(x=>x[0]).join(""),en}}
const realLifeQuestions=sceneData.map(([scene,lesson,q,qe,a,ae],i)=>({scene,lesson,id:"real-life-"+scene+"-"+i,question:sceneSentence(q,qe),answer:sceneSentence(a,ae)}));

// Original comparison questions. Each correct answer is a reviewed model,
// and each error is deliberately ungrammatical for the stated English meaning.
const comparisonData=[
[1,"wa-ga","wa / ga · topic and subject","私~noun~watashi|は~part~wa|学生~noun~gakusei|です~end~desu","I am a student.",1,"に~part~ni","を~part~o","で~part~de","wa introduces the topic. ga often identifies a subject, especially as the answer to who or what.","o marks a direct object, not the topic of a copular sentence.",2],
[2,"ka-question","ka · question ending","お名前~noun~onamae|は~part~wa|何~noun~nan|です~end~desu|か~part~ka","What is your name?",4,"の~part~no","を~part~o","に~part~ni","ka marks a polite question at the end of a sentence.","o cannot end this polite question.",2],
[3,"time-wa","wa · time as topic","今日~time~kyō|は~part~wa|元気~na~genki|です~end~desu","As for today, I am well.",1,"を~part~o","へ~part~e","で~part~de","wa marks today's topic. A relative day such as kyō normally needs no ni in a simple time expression.","o marks an object, not the topic.",1],
[4,"no-possession","no · possession / description","私~noun~watashi|の~part~no|本~noun~hon|です~end~desu","It is my book.",1,"を~part~o","で~part~de","へ~part~e","no links a noun to another noun, including possession.","o does not connect a possessor to a noun.",1],
[5,"e-direction","e / de · motion or action","駅~noun~eki|へ~part~e|行きます~verb~ikimasu","I am going to the station.",1,"で~part~de","を~part~o","の~part~no","e marks direction. ni can also mark a destination; de marks an action location or means.","eki de ikimasu cannot express going TO the station.",1],
[6,"masen","masu / masen · present negative","明日~time~ashita|学校~noun~gakkō|へ~part~e|行きません~verb~ikimasen","I will not go to school tomorrow.",3,"行きます~verb~ikimasu","行きました~verb~ikimashita","行きませんでした~verb~ikimasen deshita","masen is the polite non-past negative; masen deshita is past negative.","The present positive form does not express the negative meaning.",1],
[7,"o-object","o / de · object or action location","ご飯~noun~gohan|を~part~o|食べます~verb~tabemasu","I will eat rice.",1,"で~part~de","へ~part~e","に~part~ni","o marks the thing being eaten. de marks the place of an action.","gohan de tabemasu cannot mean eating rice as the direct object.",1],
[8,"past-negative","mashita / masen deshita","昨日~time~kinō|朝ご飯~noun~asagohan|を~part~o|食べませんでした~verb~tabemasen deshita","I did not eat breakfast yesterday.",3,"食べました~verb~tabemashita","食べません~verb~tabemasen","食べます~verb~tabemasu","Use masen deshita for a polite negative past statement.","mashita means the action happened, not that it didn't.",1],
[9,"de-location","de / ni · where an action happens","家~noun~ie|で~part~de|日本語~noun~nihongo|を~part~o|勉強します~suruverb~benkyō shimasu","I study Japanese at home.",1,"に~part~ni","を~part~o","へ~part~e","de marks the location where an action happens; ni marks a destination or location of existence.","Use de, not ni, for the place where studying happens.",1],
[10,"o-buy","o · what you buy","牛乳~noun~gyūnyū|を~part~o|買います~verb~kaimasu","I will buy milk.",1,"へ~part~e","で~part~de","に~part~ni","o marks the object of kaimasu. e and ni can identify a destination, not the object being bought.","Milk is the object of buying; e does not express that role.",1],
[11,"i-negative","i-adjective · present negative","この~phrase~kono|料理~noun~ryōri|は~part~wa|おいしくない~adj~oishikunai|です~end~desu","This dish is not tasty.",3,"おいしい~adj~oishii","おいしかった~adj~oishikatta","おいしくなかった~adj~oishikunakatta","Drop the final i and add kunai. Past negative is kunakatta.","oishii is positive; use oishikunai for the stated meaning.",1],
[12,"ga-suki","ga / o · likes","寿司~noun~sushi|が~part~ga|好き~na~suki|です~end~desu","I like sushi.",1,"を~part~o","へ~part~e","で~part~de","With suki desu, ga marks the thing liked in a standard beginner construction.","The model pattern is sushi ga suki desu, not sushi o suki desu.",1],
[13,"i-link","i-adjectives · joining descriptions","この~phrase~kono|料理~noun~ryōri|は~part~wa|安くて~adj~yasukute|おいしい~adj~oishii|です~end~desu","This dish is inexpensive and tasty.",3,"安い~adj~yasui","安かった~adj~yasukatta","安くない~adj~yasukunai","Use the kute form to connect two i-adjectives.","yasui cannot link directly to oishii in this model.",1],
[14,"ga-understand","ga / o · understanding","日本語~noun~nihongo|が~part~ga|わかります~verb~wakarimasu","I understand Japanese.",1,"へ~part~e","に~part~ni","で~part~de","ga commonly marks what is understood with wakarimasu.","e expresses direction, not the understood language.",1],
[15,"no-family","no · family relationship","友達~noun~tomodachi|の~part~no|お母さん~noun~okāsan|です~end~desu","It is my friend's mother.",1,"を~part~o","で~part~de","へ~part~e","no links the friend and their mother. okāsan is respectful when discussing someone else's mother.","Use no to connect two nouns in this relationship.",1],
[16,"ni-time","ni / de · date","五月~time~gogatsu|に~part~ni|日本~noun~Nihon|へ~part~e|行きます~verb~ikimasu","I will go to Japan in May.",1,"で~part~de","を~part~o","へ~part~e","ni marks a specific time point such as a month. e marks the direction of travel.","go-gatsu de does not mark the intended date of going.",1],
[17,"ni-live","ni / de · residence","日本~noun~Nihon|に~part~ni|住んでいます~verb~sunde imasu","I live in Japan.",1,"へ~part~e","を~part~o","で~part~de","With sumu (to live), use ni for the place of residence. de marks locations of actions such as working.","e indicates movement toward a place, not residence.",1],
[18,"amari","amari + negative","あまり~adv~amari|日本語~noun~nihongo|が~part~ga|話せません~verb~hanasemasen","I cannot speak Japanese very well.",3,"話せます~verb~hanasemasu","話しました~verb~hanashimashita","話します~verb~hanashimasu","amari usually pairs with a negative form to mean not much/not very.","hanasemasu is positive and changes the meaning.",1],
[19,"na-past","na-adjective · negative past","昨日~time~kinō|は~part~wa|暇~na~hima|じゃありませんでした~end~ja arimasen deshita","I was not free yesterday.",3,"です~end~desu","でした~end~deshita","じゃありません~end~ja arimasen","For polite past negative of a na-adjective use ja arimasen deshita.","desu is present positive, not past negative.",1],
[20,"kereba","kereba / kunakereba · condition","安ければ~adj~yasukereba|買います~verb~kaimasu","If it is cheap, I will buy it.",0,"安くなければ~adj~yasukunakereba","安かった~adj~yasukatta","安くない~adj~yasukunai","kereba is positive conditional. kunakereba is negative conditional.","yasukunakereba would mean if it is NOT cheap.",1],
[9,"o-de","de and o · place and object","レストラン~noun~resutoran|で~part~de|魚~noun~sakana|を~part~o|食べます~verb~tabemasu","I eat fish at the restaurant.",3,"に~part~ni","へ~part~e","で~part~de","The restaurant is the place of the action (de); fish is the direct object (o).","Use o to mark what is eaten.",1],
[17,"ni-e","ni / e · residence or direction","東京~noun~Tōkyō|に~part~ni|住んでいます~verb~sunde imasu","I live in Tokyo.",1,"へ~part~e","を~part~o","で~part~de","ni marks the place of residence. e is used for directional movement rather than residence.","e cannot express where someone lives in this model.",1],
[20,"kunakereba","negative conditional","高くなければ~adj~takakunakereba|買います~verb~kaimasu","If it is not expensive, I will buy it.",0,"高ければ~adj~takakereba","高かった~adj~takakatta","高い~adj~takai","Drop the final i and add kunakereba for a negative conditional.","takakereba means if it is expensive, not if it isn't.",1]
];
// Replace two distractors that would otherwise be valid alternatives, or
// require the specifically labelled target in the prompt.
function trip(s){return s.split("~")}
const comparisons=comparisonData.map(([lesson,id,topic,raw,en,slot,a,b,c,rule,why,error],i)=>{
 const sentence=sceneSentence(raw,en),tokens=interactiveTokens(sentence),options=[tokens[slot],trip(a),trip(b),trip(c)];
 return {lesson,id,topic,sentence,tokens,slot,options,rule,why,error};
});
// Each scenario deliberately follows a single coherent short model dialogue.
const simulatorScenes=[
["work","At the factory",[
[9,"今日~time~kyō|どこ~noun~doko|で~part~de|仕事~suru~shigoto|を~part~o|します~verb~shimasu|か~part~ka","Where will you work today?","工場~noun~kōjō|で~part~de|仕事~suru~shigoto|を~part~o|します~verb~shimasu","I will work at the factory."],
[20,"工場~noun~kōjō|で~part~de|何~noun~nani|を~part~o|します~verb~shimasu|か~part~ka","What will you do at the factory?","モーター~noun~mōtā|を~part~o|組み立てます~verb~kumitatemasu","I will assemble a motor."],
[20,"昨日~time~kinō|も~part~mo|組み立てました~verb~kumitatemashita|か~part~ka","Did you assemble one yesterday too?","いいえ~phrase~iie|ファン~noun~fan|を~part~o|分解しました~suruverb~bunkai shimashita","No, I disassembled a fan."]]],
["restaurant","Ordering lunch",[
[7,"何~noun~nani|を~part~o|食べます~verb~tabemasu|か~part~ka","What will you eat?","ラーメン~noun~rāmen|を~part~o|食べます~verb~tabemasu","I will eat ramen."],
[9,"何~noun~nani|を~part~o|飲みます~verb~nomimasu|か~part~ka","What will you drink?","水~noun~mizu|を~part~o|飲みます~verb~nomimasu","I will drink water."],
[11,"ラーメン~noun~rāmen|は~part~wa|どう~adv~dō|です~end~desu|か~part~ka","How is the ramen?","とても~adv~totemo|おいしい~adj~oishii|です~end~desu","It is very tasty."]]],
["shopping","Buying an umbrella",[
[10,"何~noun~nani|を~part~o|買います~verb~kaimasu|か~part~ka","What will you buy?","傘~noun~kasa|を~part~o|買います~verb~kaimasu","I will buy an umbrella."],
[12,"どんな~phrase~donna|傘~noun~kasa|が~part~ga|好き~na~suki|です~end~desu|か~part~ka","What kind of umbrella do you like?","白い~adj~shiroi|傘~noun~kasa|が~part~ga|好き~na~suki|です~end~desu","I like white umbrellas."],
[20,"この~phrase~kono|傘~noun~kasa|を~part~o|買います~verb~kaimasu|か~part~ka","Will you buy this umbrella?","安ければ~adj~yasukereba|買います~verb~kaimasu","If it is cheap, I will buy it."]]],
["travel","A day in Tokyo",[
[5,"今日~time~kyō|どこ~noun~doko|へ~part~e|行きます~verb~ikimasu|か~part~ka","Where are you going today?","東京~noun~Tōkyō|へ~part~e|行きます~verb~ikimasu","I will go to Tokyo."],
[9,"東京~noun~Tōkyō|で~part~de|何~noun~nani|を~part~o|します~verb~shimasu|か~part~ka","What will you do in Tokyo?","買い物~suru~kaimono|を~part~o|します~verb~shimasu","I will go shopping."],
[6,"明日~time~ashita|も~part~mo|東京~noun~Tōkyō|へ~part~e|行きます~verb~ikimasu|か~part~ka","Will you go to Tokyo tomorrow too?","いいえ~phrase~iie|行きません~verb~ikimasen","No, I will not."]]],
["home","Dinner at home",[
[3,"今日~time~kyō|は~part~wa|元気~na~genki|です~end~desu|か~part~ka","Are you well today?","はい~phrase~hai|元気~na~genki|です~end~desu","Yes, I am well."],
[7,"晩ご飯~noun~bangohan|に~part~ni|何~noun~nani|を~part~o|食べます~verb~tabemasu|か~part~ka","What will you eat for dinner?","魚~noun~sakana|を~part~o|食べます~verb~tabemasu","I will eat fish."],
[12,"魚~noun~sakana|が~part~ga|好き~na~suki|です~end~desu|か~part~ka","Do you like fish?","はい~phrase~hai|好き~na~suki|です~end~desu","Yes, I do."]]],
["introduction","Meeting a new colleague",[
[1,"お名前~noun~onamae|は~part~wa|何~noun~nan|です~end~desu|か~part~ka","What is your name?","田中~noun~Tanaka|と~part~to|申します~verb~mōshimasu","My name is Tanaka."],
[17,"どこ~noun~doko|出身~noun~shusshin|です~end~desu|か~part~ka","Where are you from?","大阪~noun~Ōsaka|出身~noun~shusshin|です~end~desu","I am from Osaka."],
[17,"今~time~ima|どこ~noun~doko|に~part~ni|住んでいます~verb~sunde imasu|か~part~ka","Where do you live now?","東京~noun~Tōkyō|に~part~ni|住んでいます~verb~sunde imasu","I live in Tokyo."]]]
];

const examResults=load("nb.examResults",{})||{};
let simulatorSelection=load("nb.simulatorSelection","work"),examLesson=Number(load("nb.examLesson",1));
function comparisonQuestions(kind,ls=interactiveLessons()){
  const ids=new Set(ls.map(l=>l.id));
  return comparisons.filter(q=>ids.has(q.lesson)).map(q=>({...q,kind,recordKey:JSON.stringify([kind,q.lesson,q.id]),signature:kind+":"+q.id}));
}
function pairQuestions(ls=interactiveLessons()){
  const out=[];
  for(const l of ls){
    const seenRo=new Set(),seenEn=new Set(),words=entries("words",[l]).filter(w=>{
      const ro=blankNorm(w.romaji||""),en=w.en?.trim().toLowerCase();
      if(!ro||!en||seenRo.has(ro)||seenEn.has(en))return false;
      seenRo.add(ro);seenEn.add(en);return true;
    });
    const push=(id,pairs,topic)=>out.push({kind:"pairs",lesson:l.id,recordKey:JSON.stringify(["pairs",l.id,id]),signature:"pairs:"+l.id+":"+id,pairs,topic});
    for(let i=0;i+1<words.length;i+=4)push("words-"+(words[i].id||i),words.slice(i,i+4).map(w=>({token:[w.jp,w.type,w.romaji],right:w.en})),"Match Japanese to English");
    for(const w of words.filter(w=>wordForms(w).length>=4).slice(0,3)){
      const forms=wordForms(w).slice(0,4);
      if(new Set(forms.map(f=>blankNorm(f.ro))).size===4)push("forms-"+(w.id||w.jp),forms.map(f=>({token:[f.jp,w.type,f.ro],right:f.label})),"Match each form to its tense");
    }
  }
  return out;
}
function simulatorQueue(id){
  const scene=simulatorScenes.find(s=>s[0]===id)||simulatorScenes[0];
  return scene[2].map(([lesson,q,qe,a,ae],i)=>{
    const question=sceneSentence(q,qe),sentence=sceneSentence(a,ae),key="sim-"+scene[0]+"-"+i;
    return {kind:"conversation",lesson,question,sentence,tokens:interactiveTokens(sentence),scene:scene[0],scenarioTitle:scene[1],simulator:true,signature:key,recordKey:JSON.stringify(["conversation",lesson,key])};
  });
}
function examWords(p){
  const unique=[...new Set(p.word.map(q=>q.word.en))];
  const fallback=[...new Set(entries("words",lessons).map(w=>w.en).filter(Boolean))];
  return p.word.map(q=>{
    const choices=[q.word.en,...unique.filter(x=>x!==q.word.en).slice(0,3)];
    for(const en of fallback)if(choices.length<4&&!choices.includes(en))choices.push(en);
    return {...q,kind:"exam-word",options:choices,recordKey:JSON.stringify(["exam-word",q.lesson,q.word.id||q.word.jp]),signature:"exam-word:"+q.word.jp};
  }).filter(q=>q.options.length>=2);
}
function examQueue(p,ls){
  const out=[],used=new Set();
  function take(items,n){for(const q of shuffle(items)){if(n<=0)break;if(used.has(q.signature))continue;used.add(q.signature);out.push(q);n--}}
  take(examWords(p),5);take(p.builder,4);take(p.cloze,4);take(comparisonQuestions("compare",ls),1);take(comparisonQuestions("mistake",ls),1);
  take([...examWords(p),...p.builder,...p.cloze],15-out.length);
  return shuffle(out);
}
function additionalReview(p){
  return [...comparisonQuestions("compare",lessons),...comparisonQuestions("mistake",lessons),...pairQuestions(lessons),...simulatorScenes.flatMap(s=>simulatorQueue(s[0])),...examWords(p)].filter(q=>interactiveRecords[q.recordKey]);
}
function startExam(id){
  if(!findLesson(id))return;
  examLesson=Number(id);save("nb.examLesson",examLesson);
  interactiveBack=view==="lesson"||view==="interactive"&&interactiveBack==="lesson"?"lesson":"lessons";view="interactive";startInteractive("exam");
}
function examDescription(id){const r=examResults[id];return r?"Best: "+r.best+"% · "+r.attempts+" attempt(s)":"15 questions · vocabulary, grammar and sentences";}
function advancedPracticeCard(){
  const box=card(el("h2","","Skills & challenges"));
  for(const [mode,icon,desc] of [["compare","⇄","Compare particles and forms in context."],["pairs","⋈","Match vocabulary and conjugation pairs."],["mistake","!","Find the wrong card and fix it."]]){
    const b=btn("",()=>startInteractive(mode),"advanced-mode");b.append(el("span","advanced-mode-icon "+mode,icon),add(el("span","grow"),el("strong","",interactiveLabels[mode]),el("small","muted",desc)),el("span","menu-chevron","›"));box.append(b);
  }
  const sim=el("select","full");sim.setAttribute("aria-label","Choose conversation scenario");
  for(const [id,label] of simulatorScenes){const opt=el("option","",label);opt.value=id;sim.append(opt)}
  if(!simulatorScenes.some(s=>s[0]===simulatorSelection))simulatorSelection=simulatorScenes[0][0];
  sim.value=simulatorSelection;sim.onchange=()=>{simulatorSelection=sim.value;save("nb.simulatorSelection",simulatorSelection)};
  box.append(el("h3","","Conversation Simulator"),para("Follow a complete short conversation. Build each reply.","muted"),sim,btn("Start simulator",()=>startInteractive("simulator"),"primary full"));
  const select=el("select","full");select.setAttribute("aria-label","Exam lesson");
  for(const l of lessons){const opt=el("option","","Lesson "+titleId(l.id)+" · "+l.title);opt.value=String(l.id);select.append(opt)}
  if(interactiveScope!=="all"&&findLesson(interactiveScope))examLesson=Number(interactiveScope);
  if(!findLesson(examLesson))examLesson=lessons[0]?.id||1;
  select.value=String(examLesson);const status=para(examDescription(examLesson),"muted");
  select.onchange=()=>{examLesson=Number(select.value);save("nb.examLesson",examLesson);status.textContent=examDescription(examLesson)};
  box.append(el("h3","","Lesson Exam"),select,status,btn("Start lesson exam",()=>startExam(examLesson),"primary full"));
  return box;
}
function advancedChoices(q,c,box,finish){
  const grid=el("div","interactive-choice-grid");
  c.options.forEach((t,i)=>{
    const correct=q.kind==="exam-word"?t===q.word.en:t[0]===q.options[0][0]&&blankNorm(t[2])===blankNorm(q.options[0][2]);
    const choose=()=>{c.selected=i;finish(correct&&!c.hadMistake)};
    const b=q.kind==="exam-word"?btn(t,choose,"interactive-choice"):interactiveWordButton(t,choose,"interactive-choice");
    if(c.result!==null){b.disabled=true;if(correct)b.classList.add("good");else if(c.selected===i)b.classList.add("bad")}
    grid.append(b);
  });box.append(grid);
}
function renderAdvancedQuestion(q,c,box,finish){
  if(q.kind==="pairs"){
    box.append(el("h2","interactive-prompt",q.topic),para(c.pairMatched.length+" / "+q.pairs.length+" matched","muted"));
    const grid=el("div","pair-grid"),left=el("div","pair-column"),right=el("div","pair-column");
    q.pairs.forEach((p,i)=>{
      const b=interactiveWordButton(p.token,()=>{c.pairLeft=i;c.pairWrong=-1;render()},"pair-button");
      b.disabled=c.pairMatched.includes(i)||c.result!==null;b.classList.toggle("matched",c.pairMatched.includes(i));b.classList.toggle("selected",c.pairLeft===i);left.append(b);
    });
    c.pairOrder.forEach(i=>{
      const b=btn(q.pairs[i].right,()=>{
        if(c.pairLeft===i){c.pairMatched.push(i);c.pairLeft=-1;c.pairWrong=-1;if(c.pairMatched.length===q.pairs.length){finish(c.pairErrors===0);return}}
        else{c.pairErrors++;c.pairWrong=i}render();
      },"pair-button");
      b.disabled=c.pairMatched.includes(i)||c.pairLeft<0||c.result!==null;b.classList.toggle("matched",c.pairMatched.includes(i));b.classList.toggle("bad",c.pairWrong===i);right.append(b);
    });grid.append(left,right);box.append(grid);
    if(c.pairWrong>=0)box.append(para("Not a match — try another meaning.","muted"));
    return;
  }
  if(q.kind==="exam-word"){
    box.append(el("small","eyebrow","Choose the meaning"),add(el("div","interactive-word"),studyToken(q.word.jp,q.word.type,q.word.romaji)));
    advancedChoices(q,c,box,finish);return;
  }
  box.append(el("small","eyebrow",q.topic),el("h2","interactive-prompt",q.sentence.en));
  const line=el("div","cardline sentence-line interactive-cloze");
  if(q.kind==="mistake"&&!c.found&&c.result===null){
    box.append(para("Tap the card that does not match the English meaning.","muted"));
    q.tokens.forEach((t,i)=>{const b=interactiveWordButton(i===q.slot?q.options[q.error]:t,()=>{if(i===q.slot){c.found=true;c.wrongSpot=-1}else{c.hadMistake=true;c.wrongSpot=i}render()},"mistake-token");if(c.wrongSpot===i)b.classList.add("bad");line.append(b)});
    box.append(line);if(c.wrongSpot>=0)box.append(para("That card is fine. Look for another one.","muted"));
    return;
  }
  if(q.kind==="mistake")box.append(para("Choose the replacement.","muted"));
  q.tokens.forEach((t,i)=>line.append(blankToken(t,i===q.slot&&c.result===null)));box.append(line);
  advancedChoices(q,c,box,finish);
  if(c.result===null)box.append(btn("Show answer",()=>finish(false),"interactive-plain full"));
}
function advancedFeedback(q,c,box){
  if(q.kind==="pairs"){box.append(para(c.pairErrors?c.pairErrors+" incorrect match attempt(s). All pairs completed.":"Every pair matched on the first try."));return}
  if(q.kind==="exam-word"){box.append(para(q.word.en));return}
  box.append(sentenceLine(q.sentence,null,false),para(q.rule),para(q.why,"muted"));
}
function simulatorHistory(s,box){
  const q=s.queue[s.index];box.append(el("h3","",q.scenarioTitle),para("Conversation · Turn "+(s.index+1)+" / "+s.queue.length,"muted"));
  for(let i=0;i<s.index;i++){
    const prior=s.queue[i],d=el("details","sim-history");d.append(el("summary","","Turn "+(i+1)+" · "+prior.question.en),add(el("div","sim-bubble"),sentenceLine(prior.question,null,false)),add(el("div","sim-bubble reply"),el("small","muted","Model reply"),sentenceLine(prior.sentence,null,false)));box.append(d);
  }
}
function persistExam(s){
  if(s.saved||!s.queue.length)return;s.saved=true;
  const id=s.queue[0].lesson,score=Math.round(s.correct/s.queue.length*100),old=examResults[id]||{};
  examResults[id]={best:Math.max(old.best||0,score),last:score,attempts:(old.attempts||0)+1,total:s.queue.length,lastAt:Date.now()};
  save("nb.examResults",examResults);
}
function renderExamSummary(s){
  const score=Math.round(s.correct/s.queue.length*100)||0,box=card(el("h2","","Exam complete"),el("div","exam-score",score+"%"),bar(s.correct,s.queue.length),para(s.correct+" / "+s.queue.length+" correct · "+s.skipped+" skipped"),para(score>=80?"Great work!":"Review the topics below and try again.","muted"));
  for(const [kind,label] of [["exam-word","Vocabulary"],["builder","Sentence building"],["cloze","Grammar"],["compare","Grammar comparison"],["mistake","Find the mistake"]]){
    const results=s.results.filter(x=>x?.kind===kind);if(results.length)box.append(row(el("span","",label),el("strong","",results.filter(x=>x.correct).length+"/"+results.length)));
  }
  if(guidedOnScreen())box.append(guidedStepButton());
  else box.append(btn("Retake exam",()=>startExam(s.queue[0].lesson),"primary full"),btn(interactiveBack==="progress"?"Back to Progress":interactiveBack==="lesson"?"Back to Lesson":"Back to Builder",leaveInteractiveRound,"full"));
  main.append(box);
}

function interactivePools(ls=interactiveLessons()){
  const p={word:[],builder:[],cloze:[],conversation:[],transform:[],tokens:[]},seen=new Set();
  function addItem(kind,lesson,id,fields){
    const recordKey=JSON.stringify([kind,lesson,id]);
    if(seen.has(recordKey))return;seen.add(recordKey);
    p[kind].push({kind,lesson,recordKey,...fields});
  }
  const words=entries("words",ls);
  for(const word of words){
    if(!word.en||!word.romaji)continue;
    addItem("word",word.lesson,word.id||word.jp,{word,signature:"word:"+word.jp});
    p.tokens.push([word.jp,word.type,word.romaji]);
    const forms=wordForms(word).slice(0,4);
    if(forms.length===4){
      const context=word.polite==="申します"?[["私の意見","noun","watashi no iken"],"を","state my opinion","stated my opinion",false]:undefined;
      const variants=forms.map(form=>practiceFormExample(word,form,context));
      if(variants.every(v=>interactiveTokens(v)))p.transform.push({word,variants,lesson:word.lesson});
    }
  }
  function addSentence(s,l,sourceId,resultKey){
    const tokens=interactiveTokens(s);
    if(!tokens||tokens.length>18)return;
    const signature="sentence:"+sentenceText(s),fields={sentence:s,tokens,resultKey,signature};
    p.tokens.push(...tokens);
    if(tokens.length>=2)addItem("builder",l.id,sourceId,fields);
    const grammar=tokens.flatMap((t,i)=>["verb","suruverb","adj","na","end"].includes(t[1])&&blankNorm(t[2])?[i]:[]);
    const lexical=tokens.flatMap((t,i)=>blankAnswer(t)?[i]:[]);
    const particles=tokens.flatMap((t,i)=>t[1]==="part"&&blankNorm(t[2])?[i]:[]);
    const positions=[...new Set([grammar[0]??lexical[0]??particles[0],particles[0]].filter(i=>i!==undefined))];
    for(const i of positions)addItem("cloze",l.id,sourceId+"-"+i,{...fields,missing:i});
  }
  for(const l of ls){
    const sentenceIds=new Set();
    for(const s of l.sentences){
      const id=s.id||sentenceText(s);
      addSentence(s,l,id,sentenceAssessmentItem(s,l.id).resultKey);
      sentenceIds.add(sentenceText(s));
    }
    for(const [i,ex] of (l.exercises||[]).entries()){
      if(!ex.answer?.tokens)continue;
      // Keep separately marked exercises selectable in the mistake review.
      const resultKey=assessmentKey("exercise",l.id,ex.id||ex.prompt+"|"+ex.answer.jp+"|"+i);
      if(!sentenceIds.has(sentenceText(ex.answer))||studyResults[resultKey]==="review"){
        addSentence(ex.answer,l,"exercise-"+i,resultKey);
      }
    }
    for(const [i,qa] of (l.questionsAndAnswers||[]).entries()){
      const question=interactiveTokens(qa.question),tokens=interactiveTokens(qa.answer);
      if(!question||!tokens||tokens.length>18)continue;
      addItem("conversation",l.id,qa.question.id||sentenceText(qa.question)+"-"+i,{question:qa.question,sentence:qa.answer,tokens,resultKey:assessmentKey("qa",l.id,qa.question.id||sentenceText(qa.question)+"-"+i),signature:"qa:"+sentenceText(qa.question)});
    }
  }
  for(const r of realLifeQuestions){
    if(!ls.some(l=>l.id===r.lesson))continue;
    const question=interactiveTokens(r.question),tokens=interactiveTokens(r.answer);
    if(question&&tokens)addItem("conversation",r.lesson,r.id,{question:r.question,sentence:r.answer,tokens,scene:r.scene,resultKey:assessmentKey("qa",r.lesson,r.id),signature:"real-life:"+r.id});
  }
  return p;
}
function interactiveStatus(q){
  const record=interactiveRecords[q.recordKey];
  const manual=q.resultKey?studyResults[q.resultKey]:"";
  if(manual==="review"||record?.last==="review")return "review";
  if(manual==="known"||record?.last==="known"||(q.word&&known[wordKey(q.word)])||(q.sentence&&known[sentenceKey(q.sentence)]))return "known";
  return "";
}
function interactivePriority(q,now=Date.now()){
  const r=interactiveRecords[q.recordKey],status=interactiveStatus(q);
  if(r?.last==="review")return 0;
  if(status==="review")return 0.5;
  if(r&&r.due<=now)return 1;
  if(q.word&&reviewRecords[wordKey(q.word)]?.due<=now)return 1;
  if(!status)return 2;
  return r&&r.due>now?4:3;
}
function rankedInteractive(items){return shuffle(items).sort((a,b)=>interactivePriority(a)-interactivePriority(b))}
// Study modes share the existing marks, scheduling, and answer history.
const ALL_DAILY_TYPES=["word","builder","cloze","conversation"];
const dailyOutline=[["Review priority","5"],["Vocabulary","5"],["Sentence Builder","5"],["Grammar","5"],["Conversation","5"]];
function allInteractive(p){return [...p.word,...p.builder,...p.cloze,...p.conversation]}
function isReviewDue(q,now=Date.now()){
  const r=interactiveRecords[q.recordKey];
  return interactiveStatus(q)==="review"||Boolean(r&&r.due<=now)||Boolean(q.word&&reviewRecords[wordKey(q.word)]?.due<=now);
}
function uniqueReview(items,max=15){
  const seen=new Set(),result=[];
  for(const q of rankedInteractive(items)){
    if(seen.has(q.signature))continue;
    seen.add(q.signature);result.push(q);
    if(result.length===max)break;
  }
  return result;
}
function dailyStudyCard(){
  const count=interactiveStats[interactiveDate()]?.dailyAnswered||0;
  const node=el("section","card today-study");
  const heading=add(el("div","today-study-heading"),el("span","today-study-symbol","✧"),add(el("div","grow"),el("h2","","Today's Study"),para("A balanced daily round","muted")));
  const list=el("div","today-study-list");
  for(const [name,n] of dailyOutline)list.append(row(el("span","",name),el("strong","",n)));
  node.append(heading,row(el("strong","",Math.min(25,count)+" / 25 today"),el("small","muted",count>=25?"Goal reached!":"About 10–15 minutes")),bar(Math.min(count,25),25),list,btn(count>=25?"Study again":"Start today's study",()=>launchMixed("daily"),"primary full"));
  return node;
}
function launchMixed(mode,scene=null){
  interactiveScope="all";save("nb.interactiveScope",interactiveScope);interactiveBack=view==="progress"?"progress":view==="lesson"?"lesson":"lessons";
  if(scene)interactiveScene=scene;
  view="interactive";startInteractive(mode);
}
function smartReviewCard(){
  const pool=interactivePools(lessons);const candidates=uniqueReview([...allInteractive(pool),...additionalReview(pool)].filter(q=>isReviewDue(q)),Infinity);
  return card(el("h2","","Smart Review"),para(candidates.length+" items to review · words, sentences and grammar","muted"),para("Practice previously missed or due items first."),btn(candidates.length?"Review difficult items":"Start today's study",()=>launchMixed(candidates.length?"smart":"daily"),"primary full"));
}
let interactiveScene=load("nb.interactiveScene","all");
function realLifeCard(){
  const select=el("select","full");select.setAttribute("aria-label","Conversation situation");
  for(const [id,label] of [["all","All situations"],...Object.entries(sceneNames)]){
    const opt=el("option","",label);opt.value=id;select.append(opt);
  }
  if(interactiveScene!=="all"&&!Object.hasOwn(sceneNames,interactiveScene))interactiveScene="all";
  select.value=interactiveScene;select.onchange=()=>{interactiveScene=select.value;save("nb.interactiveScene",interactiveScene)};
  return card(el("h2","","Real-life Conversation"),para("Practice model replies at work, in a restaurant, while shopping, travelling, at home or meeting people.","muted"),select,btn("Start conversation",()=>launchMixed("real-life",interactiveScene),"primary full"));
}
function dateOffset(days){const d=new Date();d.setDate(d.getDate()+days);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
function advancedProgressCard(){
  const week=Array.from({length:7},(_,i)=>({day:dateOffset(i-6),...interactiveStats[dateOffset(i-6)]}));
  const answered=week.reduce((sum,d)=>sum+(d.answered||0),0),correct=week.reduce((sum,d)=>sum+(d.correct||0),0);
  let streak=0,offset=interactiveStats[interactiveDate()]?.answered?0:-1;
  while(interactiveStats[dateOffset(offset)]?.answered){streak++;offset--}
  const stats=el("div","advanced-progress-grid");
  for(const [name,value] of [["Answers this week",String(answered)],["Accuracy",answered?Math.round(correct/answered*100)+"%":"—"],["Study streak",streak+" days"],["Today's Study",Math.min(25,interactiveStats[interactiveDate()]?.dailyAnswered||0)+"/25"]])stats.append(add(el("div","advanced-stat"),el("strong","",value),el("small","muted",name)));
  const chart=el("div","advanced-week");const peak=Math.max(1,...week.map(d=>d.answered||0));
  for(const d of week){const col=el("div","advanced-day"),chartbar=el("div","advanced-day-bar"),fill=el("i");fill.style.height=100*(d.answered||0)/peak+"%";chartbar.append(fill);col.append(el("strong","",String(d.answered||0)),chartbar,el("small","muted",new Date(d.day+"T12:00:00").toLocaleDateString("en",{weekday:"short"})));chart.append(col)}
  const block=card(el("h2","","Activity & accuracy"),stats,el("h3","","Last 7 days"),chart);
  const pool=interactivePools(lessons);const difficult=uniqueReview([...allInteractive(pool),...additionalReview(pool)].filter(q=>interactiveStatus(q)==="review"),Infinity);
  block.append(el("h3","","Areas to review"));
  for(const [kind,label] of [["word","Vocabulary"],["builder","Sentence Builder"],["cloze","Grammar"],["conversation","Conversation"],["compare","Grammar Comparison"],["pairs","Match the Pairs"],["mistake","Find the Mistake"],["exam-word","Exam vocabulary"]]){
    const n=difficult.filter(q=>q.kind===kind).length;const records=Object.entries(interactiveRecords).filter(([key])=>{try{return JSON.parse(key)[0]===kind}catch{return false}}).map(([,v])=>v),attempts=records.reduce((a,r)=>a+(r.attempts||0),0),correct=records.reduce((a,r)=>a+(r.correct||0),0);block.append(row(add(el("span","grow"),el("strong","",label),el("small","muted",attempts?Math.round(correct/attempts*100)+"% correct · "+attempts+" attempts":"No recorded attempts")),el("strong","",n+" to review")));
  }
  return block;
}

function interactiveQueue(mode,p){
  const all=allInteractive(p);
  if(mode==="smart")return uniqueReview([...all,...additionalReview(p)].filter(q=>isReviewDue(q)),15);
  if(mode==="compare"||mode==="mistake")return rankedInteractive(comparisonQuestions(mode)).slice(0,20);
  if(mode==="pairs")return rankedInteractive(pairQuestions()).slice(0,20);
  if(mode==="simulator")return simulatorQueue(simulatorSelection);
  if(mode==="exam")return examQueue(p,[findLesson(examLesson)].filter(Boolean));
  if(mode==="lesson-practice"){
    const out=[],used=new Set();
    function take(items,n){for(const q of rankedInteractive(items)){if(n<=0)break;if(used.has(q.signature))continue;used.add(q.signature);out.push(q);n--}}
    for(const [kind,n] of [["word",3],["builder",3],["cloze",3],["conversation",1]])take(p[kind],n);
    take(all,10-out.length);return shuffle(out);
  }
  if(mode==="real-life")return uniqueReview(p.conversation.filter(q=>q.scene&&(interactiveScene==="all"||interactiveScene===q.scene)),10);
  if(mode!=="daily")return rankedInteractive(p[mode]||[]).slice(0,20);
  const out=[],used=new Set(),signatures=new Set();
  function take(items,count){
    for(const q of rankedInteractive(items)){
      if(count<=0)break;
      if(used.has(q.recordKey)||signatures.has(q.signature))continue;
      used.add(q.recordKey);signatures.add(q.signature);out.push(q);count--;
    }
  }
  // Review first, fill the five slots with due/new material if no errors exist.
  take(all.filter(q=>isReviewDue(q)),5);take(all,5-out.length);
  for(const type of ALL_DAILY_TYPES)take(p[type],5);
  take(all,25-out.length);
  return out.slice(0,25);
}
function openInteractive(scope="all",back="lessons"){
  interactiveScope=String(scope);save("nb.interactiveScope",interactiveScope);
  interactiveBack=back;interactiveSession=null;interactiveTransform=null;nav("interactive");
}
function startInteractive(mode){
  interactiveSession=null;interactiveTransform=null;
  const p=interactivePools(mode==="exam"?[findLesson(examLesson)].filter(Boolean):mode==="real-life"||mode==="smart"?lessons:interactiveLessons());
  if(mode==="transform"){
    interactiveTransform={items:shuffle(p.transform),index:0,form:0};
  }else{
    const queue=interactiveQueue(mode,p);
    interactiveSession={mode,queue,pool:p.tokens,index:0,correct:0,answered:0,skipped:0,current:null,results:[]};
    prepareInteractive();
  }
  render();main.scrollTop=0;
}
function prepareInteractive(){
  const s=interactiveSession,q=s?.queue[s.index];if(!q)return;
  let order=q.tokens?shuffle(q.tokens.map((_,i)=>i)):[];
  if(order.length>1&&order.every((v,i)=>v===i))order.push(order.shift());
  s.current={chosen:[],editHistory:[],builderActive:null,builderAnnouncement:"",order,result:null,revealed:false,options:q.kind==="cloze"?interactiveClozeOptions(q,s.pool):q.options?shuffle(q.options):[],selected:-1,pairOrder:q.pairs?shuffle(q.pairs.map((_,i)=>i)):[],pairMatched:[],pairLeft:-1,pairWrong:-1,pairErrors:0,found:false,wrongSpot:-1,hadMistake:false};
}
function interactiveClozeOptions(q,pool){
  const target=q.tokens[q.missing],seen=new Set([blankNorm(target[2])]),wrong=[];
  const [jp,type,ro]=target;
  function add(t){
    if(!t||!blankNorm(t[2])||seen.has(blankNorm(t[2]))||t[0]===jp)return;
    seen.add(blankNorm(t[2]));wrong.push(t);
  }
  const forms=type==="adj"||type==="na"?sentenceAdjectiveForms(jp,ro,type):sentenceVerbForms(jp,ro,type);
  const usePlain=forms.some(f=>f.plainJp===jp||blankNorm(f.plain)===blankNorm(ro));
  for(const f of forms){
    if(["adj","na"].includes(type)&&!usePlain&&!forms.some(x=>x.jp===jp))continue;
    add([usePlain?f.plainJp:f.jp,type,usePlain?f.plain:f.ro]);
  }
  if(type==="part")for(const [j,r] of shuffle(particleGuide))add([j,"part",r]);
  for(const candidate of shuffle(pool.filter(t=>t[1]===type)))if(wrong.length<3)add(candidate);
  for(const candidate of shuffle(pool))if(wrong.length<3)add(candidate);
  return shuffle([target,...wrong.slice(0,3)]);
}
function interactiveModelMatch(q,chosen){
  return chosen.length===q.tokens.length&&chosen.every((n,i)=>q.tokens[n][0]===q.tokens[i][0]&&blankNorm(q.tokens[n][2])===blankNorm(q.tokens[i][2]));
}
function recordInteractive(correct){
  const s=interactiveSession,q=s?.queue[s.index],c=s?.current;
  if(!q||!c||c.result!==null)return;
  c.result=Boolean(correct);s.answered++;if(correct)s.correct++;(s.results??=[])[s.index]={kind:q.kind,correct:Boolean(correct)};
  const prev=interactiveRecords[q.recordKey]||{},days=correct?Math.max(1,Math.min(30,(prev.interval||0)*2)):0.01;
  interactiveRecords[q.recordKey]={attempts:(prev.attempts||0)+1,correct:(prev.correct||0)+Number(correct),last:correct?"known":"review",interval:days,due:Date.now()+days*86400000};
  if(q.word){
    mark(q.word,correct);
    reviewRecords[wordKey(q.word)]={due:Date.now()+days*86400000,interval:days};
    save("nb.reviewRecords",reviewRecords);
  }else if(q.resultKey){
    // A correct cloze is only partial recall: retain an existing review mark.
    if(!correct||q.kind!=="cloze"){
      studyResults[q.resultKey]=correct?"known":"review";
      save("nb.studyResults",studyResults);
      if(q.kind==="builder"&&q.sentence)mark({...q.sentence,kind:"sentences"},correct);
    }
  }
  save("nb.interactiveRecords",interactiveRecords);
  const day=interactiveDate(),today=interactiveStats[day]||{answered:0,correct:0,dailyAnswered:0};
  today.answered++;today.correct+=Number(correct);if(s.mode==="daily")today.dailyAnswered++;
  interactiveStats[day]=today;save("nb.interactiveStats",interactiveStats);
}
function nextInteractive(skip=false){
  const s=interactiveSession;if(!s)return;
  if(skip&&s.current?.result===null){s.skipped++;(s.results??=[])[s.index]={kind:s.queue[s.index].kind,correct:false,skipped:true}}
  s.index++;if(s.mode==="exam"&&s.index===s.queue.length)persistExam(s);prepareInteractive();render();main.scrollTop=0;
}
function interactiveScopeSelect(){
  const select=el("select","full interactive-scope");
  select.setAttribute("aria-label","Practice lesson");
  for(const [v,t] of [["all","All lessons"],...lessons.map(l=>[String(l.id),"Lesson "+titleId(l.id)+" · "+l.title])]){
    const option=el("option","",t);option.value=v;select.append(option);
  }
  if(interactiveScope!=="all"&&!findLesson(interactiveScope))interactiveScope="all";
  select.value=interactiveScope;
  select.onchange=()=>{interactiveScope=select.value;save("nb.interactiveScope",interactiveScope);render()};
  return select;
}
function interactiveTile(mode,icon,desc,visual){
  const b=btn("",()=>startInteractive(mode),"interactive-tile");
  const picture=el("span","interactive-tile-icon "+mode,icon);picture.setAttribute("aria-hidden","true");
  const copy=add(el("span","grow"),el("strong","",interactiveLabels[mode]),el("small","",desc));
  b.append(picture,copy,el("span","menu-chevron","›"));
  if(visual)b.append(visual);
  return b;
}
function interactivePage(){
  if(interactiveSession){interactiveRound();return}
  if(interactiveTransform){interactiveTransformPage();return}
  if(interactiveBack==="lesson")main.append(add(el("div","study-material-back-bar"),btn("← Lesson",()=>nav("lesson"),"study-material-back")));
  header("Builder","Build confidence one sentence at a time.");
  main.append(interactiveScopeSelect());
  const today=interactiveStats[interactiveDate()]||{},count=today.dailyAnswered||0;
  const daily=el("section","interactive-daily");
  daily.append(add(el("div","interactive-daily-top"),el("span","interactive-sun","✧"),add(el("div","grow"),el("h2","","Today's Study"),para("Review · vocabulary · sentences · grammar · conversation",""))),
    add(el("div","interactive-daily-progress"),el("strong","",Math.min(count,25)+" / 25 today"),el("small","",count>=25?"Daily goal reached!":"About 10 minutes")),
    bar(Math.min(count,25),25),btn(count>=25?"Practice again":"Start daily practice",()=>startInteractive("daily"),"primary full"));
  main.append(daily);
  const modes=el("div","interactive-modes");
  const sample=add(el("span","interactive-visual"),token("ashita","time"),token("gakkō","noun"),token("e","part"),token("ikimasu","verb"));
  modes.append(interactiveTile("builder","▦","Tap the cards to build a Japanese sentence.",sample),
    interactiveTile("cloze","?","Choose the word or grammar form that fits."),
    interactiveTile("transform","↔","Change tense and positive / negative forms."),
    interactiveTile("conversation","◌","Answer model questions in Japanese."));
  main.append(modes,advancedPracticeCard(),smartReviewCard(),realLifeCard());

}
function leaveInteractiveRound(){
  const toLesson=interactiveBack==="lesson"&&(guidedActive||interactiveSession?.mode==="exam");
  interactiveSession=null;interactiveTransform=null;
  nav(toLesson?"lesson":interactiveBack==="progress"?"progress":"interactive");
}
function interactiveBackBar(){
  return add(el("div","study-material-back-bar"),btn(interactiveBack==="progress"?"← Progress":interactiveBack==="lesson"&&(guidedActive||interactiveSession?.mode==="exam")?"← Lesson":"← Builder",leaveInteractiveRound,"study-material-back"));
}
function interactiveWordButton(t,onClick,cls){
  const b=btn("",onClick,cls);b.append(studyToken(...[t[0],t[1],t[2]]));if(cls==="interactive-choice"&&String(t[2]||t[1]).length>15)b.classList.add("choice-long");return b;
}
// Word IDs are token positions, so duplicate-looking words remain independent.
let builderTapBlockedUntil=0;
function builderEdit(c,next,announcement=""){
  if(c.result!==null||next.length===c.chosen.length&&next.every((n,i)=>n===c.chosen[i]))return false;
  (c.editHistory??=[]).push([...c.chosen]);
  if(c.editHistory.length>100)c.editHistory.shift();
  c.chosen=next;c.builderActive=null;c.builderAnnouncement=announcement;
  return true;
}
function builderPlace(c,id,slot){
  const next=[...c.chosen],old=next.indexOf(id);
  if(slot===null){
    if(old<0)return false;
    next.splice(old,1);return builderEdit(c,next,"Card returned to the word bank.");
  }
  const boundary=Math.max(0,Math.min(next.length,slot));
  if(old>=0)next.splice(old,1);
  next.splice(boundary-Number(old>=0&&old<boundary),0,id);
  return builderEdit(c,next,old>=0?"Card moved.":"Card inserted.");
}
function builderUndo(c){
  if(c.result!==null||!c.editHistory?.length)return false;
  c.chosen=c.editHistory.pop();c.builderActive=null;c.builderAnnouncement="Last edit undone.";return true;
}
function builderTap(c,id,inTray,event){
  if(c.result!==null||(event?.detail>0&&Date.now()<builderTapBlockedUntil))return;
  const active=c.builderActive,old=c.chosen.indexOf(active);
  if(inTray){
    if(active===id)c.builderActive=null;
    else if(old>=0){
      const to=c.chosen.indexOf(id);
      builderPlace(c,active,to+Number(old<to));
    }else c.builderActive=id;
  }else{
    // Selecting a card first gives an exact insertion point, including at the beginning.
    builderPlace(c,id,old>=0?old:c.chosen.length);
  }
  render();
}
function builderShift(c,step){
  const id=c.builderActive,index=c.chosen.indexOf(id);
  if(index<0||index+step<0||index+step>=c.chosen.length)return;
  if(builderPlace(c,id,index+(step>0?2:-1)))c.builderActive=id;
  render();
}
// Pick a boundary in DOM order, accounting for wrapped rows on narrow phones.
function builderBoundary(rects,x,y){
  if(!rects.length)return 0;
  const rows=[];
  for(const [index,r] of rects.entries()){
    let row=rows[rows.length-1];
    if(!row||r.top>=row.bottom-2){
      row={top:r.top,bottom:r.bottom,cards:[]};rows.push(row);
    }
    row.top=Math.min(row.top,r.top);row.bottom=Math.max(row.bottom,r.bottom);
    row.cards.push({index,left:r.left,right:r.right});
  }
  const distance=r=>y<r.top?r.top-y:y>r.bottom?y-r.bottom:0;
  let row=rows[0];for(const r of rows)if(distance(r)<distance(row))row=r;
  for(const r of row.cards)if(x<(r.left+r.right)/2)return r.index;
  return row.cards[row.cards.length-1].index+1;
}
function builderDropTarget(tray,bank,x,y){
  const inside=(rect)=>x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom;
  if(inside(tray.getBoundingClientRect())){
    const rects=Array.from(tray.querySelectorAll(".chosen-chip"),b=>b.getBoundingClientRect());
    return {kind:"tray",slot:builderBoundary(rects,x,y)};
  }
  return inside(bank.getBoundingClientRect())?{kind:"bank"}:null;
}
function bindBuilderDrag(button,id,c,tray,bank){
  let drag=null;
  function clearIndicator(){
    tray.classList.remove("builder-drop-target");bank.classList.remove("builder-drop-target");
    for(const b of tray.querySelectorAll(".chosen-chip"))b.classList.remove("builder-drop-before","builder-drop-after");
  }
  function indicate(target){
    clearIndicator();
    if(target?.kind==="bank"){bank.classList.add("builder-drop-target");return}
    if(target?.kind!=="tray")return;
    tray.classList.add("builder-drop-target");
    const chips=tray.querySelectorAll(".chosen-chip");
    if(target.slot<chips.length)chips[target.slot].classList.add("builder-drop-before");
    else if(chips.length)chips[chips.length-1].classList.add("builder-drop-after");
  }
  function cleanup(){
    if(!drag)return;
    const old=drag;drag=null;
    old.ghost?.remove();button.classList.remove("builder-drag-source");
    clearIndicator();
    try{if(button.hasPointerCapture?.(old.pointer))button.releasePointerCapture(old.pointer)}catch{}
  }
  button.addEventListener("pointerdown",event=>{
    if(drag||c.result!==null||event.isPrimary===false||(event.button!==undefined&&event.button!==0))return;
    const rect=button.getBoundingClientRect();
    drag={pointer:event.pointerId,startX:event.clientX,startY:event.clientY,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top,width:rect.width||rect.right-rect.left,ghost:null};
    try{button.setPointerCapture?.(event.pointerId)}catch{}
  });
  button.addEventListener("pointermove",event=>{
    if(!drag||event.pointerId!==drag.pointer)return;
    if(!drag.ghost){
      if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<8)return;
      const ghost=button.cloneNode(true);
      ghost.classList.remove("builder-selected");ghost.classList.add("builder-drag-ghost");
      ghost.setAttribute("aria-hidden","true");ghost.tabIndex=-1;
      ghost.style.width=drag.width+"px";document.body.append(ghost);drag.ghost=ghost;
      button.classList.add("builder-drag-source");
    }
    event.preventDefault();
    drag.ghost.style.transform="translate3d("+(event.clientX-drag.offsetX)+"px,"+(event.clientY-drag.offsetY)+"px,0)";
    indicate(builderDropTarget(tray,bank,event.clientX,event.clientY));
  });
  button.addEventListener("pointerup",event=>{
    if(!drag||event.pointerId!==drag.pointer)return;
    const moved=Boolean(drag.ghost),target=moved?builderDropTarget(tray,bank,event.clientX,event.clientY):null;
    cleanup();
    if(!moved)return;
    event.preventDefault();builderTapBlockedUntil=Date.now()+250;
    if(target?.kind==="tray")builderPlace(c,id,target.slot);
    else if(target?.kind==="bank")builderPlace(c,id,null);
    render();
  });
  const cancel=event=>{if(drag&&event.pointerId===drag.pointer)cleanup()};
  button.addEventListener("pointercancel",cancel);button.addEventListener("lostpointercapture",cancel);
  button.addEventListener("contextmenu",event=>event.preventDefault());
}
function builderEditor(q,c){
  const editor=el("div","builder-editor");
  const tray=el("div","interactive-tray");tray.setAttribute("aria-label","Your sentence");
  const bank=el("div","interactive-bank");bank.setAttribute("aria-label","Available cards");
  if(c.result===null)editor.classList.add("builder-editable");
  const make=(id,inTray)=>{
    const b=interactiveWordButton(q.tokens[id],e=>builderTap(c,id,inTray,e),"interactive-chip"+(inTray?" chosen-chip":""));
    b.dataset.builderId=String(id);
    if(c.result===null){
      b.setAttribute("aria-label",(q.tokens[id][2]||q.tokens[id][0])+(inTray?", select to move":", insert word"));
      if(inTray)b.setAttribute("aria-pressed",String(c.builderActive===id));
      if(c.builderActive===id)b.classList.add("builder-selected");
      bindBuilderDrag(b,id,c,tray,bank);
    }else b.disabled=true;
    return b;
  };
  for(const id of c.chosen)tray.append(make(id,true));
  if(!c.chosen.length)tray.append(para("Tap or drag the cards below.","muted"));
  editor.append(tray);
  if(c.result!==null)return editor;
  const id=c.builderActive,index=c.chosen.indexOf(id);
  if(index>=0){
    const left=btn("←",()=>builderShift(c,-1),"builder-move-button"),right=btn("→",()=>builderShift(c,1),"builder-move-button");
    left.disabled=index===0;right.disabled=index===c.chosen.length-1;
    left.setAttribute("aria-label","Move selected card left");right.setAttribute("aria-label","Move selected card right");
    const remove=btn("↩ Bank",()=>{builderPlace(c,id,null);render()},"builder-return-button");remove.setAttribute("aria-label","Return selected card to word bank");
    editor.append(add(el("div","builder-edit-controls"),left,right,remove),para("Tap another placed card to move the selection there. Tap a word below to insert before it.","builder-edit-tip"));
  }else if(c.chosen.length)editor.append(para("Drag to reorder, or tap a placed card to move it.","builder-edit-tip"));
  for(const id of c.order.filter(i=>!c.chosen.includes(i)))bank.append(make(id,false));
  // Leave the bank a drop target even when every word is in the sentence.
  if(!bank.childElementCount)bank.append(para("Drag a card here to return it.","builder-empty-bank"));
  editor.append(bank);
  const status=el("span","builder-live",c.builderAnnouncement||"");status.setAttribute("role","status");editor.append(status);
  const undo=btn("Undo",()=>{builderUndo(c);render()}),clear=btn("Clear",()=>{builderEdit(c,[],"Sentence cleared.");render()});
  undo.disabled=!c.editHistory?.length;clear.disabled=!c.chosen.length;
  editor.append(actions(undo,clear));
  return editor;
}

function interactiveRound(){
  const s=interactiveSession,q=s.queue[s.index],c=s.current;
  main.append(interactiveBackBar());
  header(interactiveLabels[s.mode],s.mode==="daily"?"Your mixed practice round.":s.mode==="smart"?"Previously missed or due items first.":s.mode==="real-life"?"Practical model conversations.":"Practice at your own pace.");
  if(!q){
    if(s.mode==="exam"&&s.queue.length){renderExamSummary(s);return}
    const empty=s.queue.length===0;
    if(guidedOnScreen()&&!empty){
      main.append(card(el("h2","","Practice complete"),para(s.correct+" / "+s.queue.length+" correct"+(s.skipped?" · "+s.skipped+" skipped":"")),guidedStepButton(),btn("Back to lesson",leaveInteractiveRound,"full")));
      return;
    }
    main.append(add(card(el("h2","",empty?"No suitable questions":"Round complete"),
      para(empty?(s.mode==="smart"?"No difficult or due items right now. You can study today’s round instead.":"Choose another lesson.") :s.correct+" / "+s.answered+" correct"+(s.skipped?" · "+s.skipped+" skipped":"")),
      btn(empty?"Choose lesson":"Practice again",()=>{if(empty){interactiveSession=null;render()}else startInteractive(s.mode)},"primary full"),
      btn(interactiveBack==="progress"?"Back to Progress":"Back to Builder",leaveInteractiveRound,"full"))));
    return;
  }
  const tracker=add(el("div","interactive-tracker"),row(el("strong","","Question "+(s.index+1)+" / "+s.queue.length),el("small","","Lesson "+titleId(q.lesson))),bar(s.index,s.queue.length),row(el("small","",interactiveLabels[q.kind]),el("small","",s.correct+" correct")));
  main.append(tracker);
  const box=card();box.classList.add("interactive-question","interactive-question-"+q.kind);
  function finish(correct){recordInteractive(correct);render()}
  if(q.kind==="word"){
    box.append(el("small","eyebrow","Recall the meaning"),add(el("div","interactive-word"),wordCard(q.word)));
    if(c.revealed){
      box.append(el("h2","",q.word.en));
      if(c.result===null)box.append(actions(btn("○ Review",()=>finish(false),"interactive-review"),btn("✓ I know it",()=>finish(true),"interactive-know")));
    }else box.append(btn("Reveal meaning",()=>{c.revealed=true;render()},"primary full"));
  }else if(["compare","pairs","mistake","exam-word"].includes(q.kind)){
    renderAdvancedQuestion(q,c,box,finish);
  }else if(q.kind==="builder"||q.kind==="conversation"){
    if(q.simulator&&s.mode==="simulator")simulatorHistory(s,box);
    if(q.scene)box.append(el("small","eyebrow",sceneNames[q.scene]));
    if(q.question)box.append(el("small","eyebrow","Question"),sentenceLine(q.question,null,false),englishReveal(q.question.en));
    box.append(el("small","eyebrow",q.question?"Build the model response":"Say in Japanese"),el("h2","interactive-prompt",q.sentence.en));
    box.append(builderEditor(q,c));
    if(c.result===null){
      const check=btn("Check sentence",()=>finish(interactiveModelMatch(q,c.chosen)),"primary full");
      check.disabled=c.chosen.length!==q.tokens.length;
      box.append(check,btn("Show model answer",()=>finish(false),"interactive-plain full"));
    }
  }else if(q.kind==="cloze"){
    box.append(el("small","eyebrow","Complete the lesson sentence"),el("h2","interactive-prompt",q.sentence.en));
    const line=el("div","cardline sentence-line interactive-cloze");
    q.tokens.forEach((t,i)=>line.append(blankToken(t,i===q.missing&&c.result===null)));
    box.append(line);
    const choices=el("div","interactive-choice-grid");
    c.options.forEach((t,i)=>{
      const b=interactiveWordButton(t,()=>{c.selected=i;finish(blankNorm(t[2])===blankNorm(q.tokens[q.missing][2]))},"interactive-choice");
      if(c.result!==null){b.disabled=true;if(blankNorm(t[2])===blankNorm(q.tokens[q.missing][2]))b.classList.add("good");else if(c.selected===i)b.classList.add("bad")}
      choices.append(b);
    });
    box.append(choices);
    if(c.result===null)box.append(btn("Show answer",()=>finish(false),"interactive-plain full"));
  }
  if(c.result!==null){
    const feedback=add(el("div","interactive-feedback "+(c.result?"correct":"review")),el("strong","",c.result?"✓ Correct!":"○ Review this again"));
    if(["compare","pairs","mistake","exam-word"].includes(q.kind)){advancedFeedback(q,c,feedback)}else if(q.kind!=="word"){
      if(!c.result&&(q.kind==="builder"||q.kind==="conversation"))feedback.append(para("This is the lesson's model order. Other Japanese word orders can also be valid.",""));
      feedback.append(sentenceLine({...q.sentence,tokens:q.tokens},null,false));
    }
    box.append(feedback,btn("Next question →",()=>nextInteractive(),"primary full"));
  }else box.append(btn("Skip question",()=>nextInteractive(true),"interactive-plain full"));
  main.append(box);
}
function interactiveTransformPage(){
  main.append(interactiveBackBar());header("Change the sentence","Explore how the complete sentence changes.");
  const s=interactiveTransform,q=s.items[s.index];
  if(!q){main.append(card(para("No transformation examples in this lesson."),btn("Back to Builder",()=>{interactiveTransform=null;render()},"full")));return}
  const forms=[["Present +","Present positive"],["Present −","Present negative"],["Past +","Past positive"],["Past −","Past negative"]];
  const controls=el("div","interactive-transform-buttons");
  forms.forEach(([label,description],i)=>{const b=btn(label,()=>{s.form=i;render()},s.form===i?"selected":"");b.setAttribute("aria-label",description);b.setAttribute("aria-pressed",String(s.form===i));controls.append(b)});
  const sentence=q.variants[s.form];
  const example=add(el("div","interactive-transform-sentence"),sentenceLine(sentence,null,false),para(sentence.en,"interactive-prompt"));
  const box=card(row(el("small","",String(s.index+1)+" / "+s.items.length),el("small","","Lesson "+titleId(q.lesson))),wordCard(q.word),controls,example);
  box.classList.add("interactive-question","interactive-question-"+q.kind);
  box.append(actions(btn("← Previous",()=>{s.index=(s.index-1+s.items.length)%s.items.length;s.form=0;render()}),btn("Next example →",()=>{s.index=(s.index+1)%s.items.length;s.form=0;render()},"primary")));
  main.append(box);
}

// Restore progress without deleting or replacing the device's existing history.
function restoreProgressBackup(pack){
  if(pack?.format!=="nihongo-progress-v1"||!pack.known||typeof pack.known!=="object"||Array.isArray(pack.known))throw Error("Choose a Nihongo Benkyo progress export (.json).");
  const fields=name=>pack[name]&&typeof pack[name]==="object"&&!Array.isArray(pack[name])?Object.entries(pack[name]):[];
  const safeKey=k=>!["__proto__","prototype","constructor"].includes(k)&&k.length<=3000;
  const recordKey=k=>{try{const a=JSON.parse(k);return Array.isArray(a)&&a.length===3&&typeof a[0]==="string"&&Number.isInteger(a[1])&&typeof a[2]==="string"}catch{return false}};
  const status=v=>["known","review"].includes(v);
  const nonnegative=n=>Number.isFinite(n)&&n>=0;
  let added=0;
  for(const [k,v] of fields("known"))if(safeKey(k)&&/^(word|sentence):/.test(k)&&v===true&&!Object.hasOwn(known,k)){known[k]=true;added++}
  for(const [k,v] of fields("studyResults"))if(safeKey(k)&&recordKey(k)&&status(v)&&!Object.hasOwn(studyResults,k)){studyResults[k]=v;added++}
  for(const [k,v] of fields("reviewRecords"))if(safeKey(k)&&/^word:/.test(k)&&v&&nonnegative(v.due)&&nonnegative(v.interval)&&!Object.hasOwn(reviewRecords,k)){reviewRecords[k]={due:v.due,interval:v.interval};added++}
  for(const [k,v] of fields("interactiveRecords"))if(safeKey(k)&&recordKey(k)&&v&&status(v.last)&&[v.attempts,v.correct,v.interval,v.due].every(nonnegative)&&v.correct<=v.attempts){
    if(!Object.hasOwn(interactiveRecords,k)){interactiveRecords[k]={attempts:v.attempts,correct:v.correct,last:v.last,interval:v.interval,due:v.due};added++}
    else{
      const local=interactiveRecords[k],attempts=Math.max(local.attempts||0,v.attempts),correct=Math.min(attempts,Math.max(local.correct||0,v.correct));
      if(attempts!==local.attempts||correct!==local.correct){interactiveRecords[k]={...local,attempts,correct};added++}
    }
  }
  for(const [k,v] of fields("interactiveStats"))if(/^\d{4}-\d{2}-\d{2}$/.test(k)&&v&&[v.answered,v.correct,v.dailyAnswered].every(nonnegative)&&v.correct<=v.answered&&v.dailyAnswered<=v.answered){
    const old=interactiveStats[k]||{answered:0,correct:0,dailyAnswered:0};
    const merged={answered:Math.max(old.answered||0,v.answered),correct:Math.max(old.correct||0,v.correct),dailyAnswered:Math.max(old.dailyAnswered||0,v.dailyAnswered)};
    if(!Object.hasOwn(interactiveStats,k)||Object.keys(merged).some(f=>merged[f]!==old[f])){interactiveStats[k]=merged;added++}
  }
  for(const [k,v] of fields("examResults"))if(/^\d+$/.test(k)&&findLesson(k)&&v&&[v.best,v.last,v.attempts,v.total,v.lastAt].every(nonnegative)&&v.best<=100&&v.last<=v.best&&v.total>0){const old=examResults[k]||{};const merged={...(old.lastAt>v.lastAt?old:{last:v.last,total:v.total,lastAt:v.lastAt}),best:Math.max(old.best||0,v.best),attempts:Math.max(old.attempts||0,v.attempts)};if(Object.keys(merged).some(f=>merged[f]!==old[f])){examResults[k]=merged;added++}}
  for(const [k,v] of fields("guidedLessons"))if(/^\d+$/.test(k)&&findLesson(k)&&Number.isInteger(v?.step)&&v.step>=0&&v.step<=guidedSteps.length&&(!guidedState(k)||guidedState(k).step<v.step)){guidedLessons[k]={step:v.step};added++}
  let ok=true;
  for(const [k,obj] of [["nb.known",known],["nb.studyResults",studyResults],["nb.interactiveRecords",interactiveRecords],["nb.interactiveStats",interactiveStats],["nb.reviewRecords",reviewRecords],["nb.examResults",examResults],["nb.guidedLessons",guidedLessons]])if(!save(k,obj))ok=false;
  if(!ok)throw Error("Some data could not be saved. Keep your backup file and free device storage before retrying.");
  return added;
}
function chooseProgressBackup(){
  const input=el("input");input.type="file";input.accept=".json,application/json";input.hidden=true;
  document.body.append(input);
  input.onchange=async()=>{try{const f=input.files?.[0];if(!f)return;if(f.size>5*1024*1024)throw Error("Choose a progress backup under 5 MB.");const n=restoreProgressBackup(JSON.parse(await f.text()));notice=n?"Progress restored · "+n+" new or updated records.":"Backup already up to date."}catch(e){notice="Restore failed: "+e.message}finally{input.remove();render()}};
  input.addEventListener("cancel",()=>input.remove());input.click();
}

function settings(){header("Settings","Your device, your study data.");let p=progress(lessons);main.append(card(el("h3","","Study progress"),para(p.learned+" / "+p.words+" words · "+p.slearned+" / "+p.sentences+" sentences"),bar(p.learned,p.words),btn("Export progress",()=>{let blob=new Blob([JSON.stringify({format:"nihongo-progress-v1",known,studyResults,interactiveRecords,interactiveStats,reviewRecords,examResults,guidedLessons:Object.fromEntries(Object.entries(guidedLessons).map(([id,state])=>[id,{step:state.step}]))},null,2)],{type:"application/json"});let a=document.createElement("a"),u=URL.createObjectURL(blob);a.href=u;a.download="Nihongo_Progress.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)},"full"),btn("Import progress backup",chooseProgressBackup,"full"),para("Merge a previous backup without removing existing progress.","muted")));let box=card(el("h3","","Lessons"),para("Import additional packs to add new lessons or replace existing lesson IDs. Your learned words and sentences stay marked.","muted"),btn("Import lesson pack",()=>fileInput.click(),"primary full"));main.append(box,card(el("h3","","Display"),btn(prefs.romaji?"Hide rōmaji":"Show rōmaji",()=>{prefs.romaji=!prefs.romaji;storePrefs();render()},"full")),card(el("h3","","Install on your phone"),para("iPhone: open in Safari, tap Share, then Add to Home Screen. Android: open in Chrome, tap the menu, then Install app or Add to Home screen."),para("Study packs and progress are stored locally in this browser or installed app. Import after installation if the browser and installed app use separate storage. Keep your downloaded pack as a backup. After the first successful download, the lesson library can open offline. PDFs are saved separately on this device when downloaded.","notice")),card(el("h3","","Offline PDFs"),para("Download the lesson PDFs once while connected to Wi-Fi. Study cards and exercises are already stored separately.","muted"),btn("Download all PDFs",downloadOfflinePdfs,"full"),para(offlinePdfStatus,"muted")),updateSettingsCard(),para("Nihongo Benkyo · v"+APP_VERSION+"","muted"))}
function activeNavigationView(){
  if(searchDialog)return "search";
  if(guidedOnScreen()||view==="interactive"&&interactiveBack==="lesson")return "lessons";
  if(["reader","lesson","notes","words","sentences","grammar"].includes(view))return "lessons";
  if(["home","review","practice","blanks"].includes(view))return "progress";
  if(view==="interactive"&&interactiveBack==="progress")return "progress";
  return view;
}
function updateNavigation(){
  for(const b of document.querySelectorAll("nav button")){
    if(b.dataset.view===activeNavigationView())b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
    if(b.dataset.view==="search")b.setAttribute("aria-expanded",String(Boolean(searchDialog)));
  }
}
function handleNavigation(target){
  if(target==="search")openWordSearch();
  else if(target==="interactive")openInteractive(interactiveScope);
  else nav(target);
}
function render(){resetVocabularyFocus();main.replaceChildren();updateNavigation();if(notice){let c=card(para(notice));if(!busy)c.append(btn("Dismiss",()=>{notice="";render()}));main.append(c)}if(view==="progress"||view==="home")progressPage();else if(view==="lessons")lessonLibrary();else if(view==="lesson")lessonPage();else if(view==="notes")notesPage();else if(view==="grammar")grammarPage();else if(view==="review")reviewPage();else if(view==="reader")reader();else if(view==="words"||view==="sentences")study(view);else if(view==="practice")practice();else if(view==="blanks")fillBlanks();else if(view==="interactive")interactivePage();else settings();appendGuidedControls()}
for(const b of document.querySelectorAll("nav button"))b.onclick=()=>handleNavigation(b.dataset.view);$("#settings-top")?.addEventListener("click",()=>nav("settings"));
$("#settings-top")?.before(sentenceSizeControl());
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

// Match the sticky Back bar to the real header height, including the iPhone safe area.
const appHeader=$("body > header");
function measureAppHeader(){
  if(appHeader)document.documentElement.style.setProperty("--nb-header-height",Math.ceil(appHeader.getBoundingClientRect().height)+"px");
}
measureAppHeader();
if(appHeader&&typeof ResizeObserver==="function")new ResizeObserver(measureAppHeader).observe(appHeader);
window.addEventListener("resize",measureAppHeader);

// Mobile Safari can report a layout viewport larger than the visible area,
// especially while its browser chrome moves. Follow the *visual* viewport
// instead of relying on position:fixed or dvh alone. Respect pinch zoom.
function syncAppViewport(){
  const vv=window.visualViewport;
  if(vv&&Number.isFinite(vv.scale)&&Math.abs(vv.scale-1)>0.02)return;
  const height=vv?.height||window.innerHeight;
  if(!Number.isFinite(height)||height<=0)return;
  const top=vv&&Number.isFinite(vv.offsetTop)?Math.max(0,vv.offsetTop):0;
  const style=document.documentElement.style;
  style.setProperty("--nb-viewport-height",Math.floor(height)+"px");
  style.setProperty("--nb-viewport-top",top+"px");
}
syncAppViewport();
window.visualViewport?.addEventListener("resize",syncAppViewport);
window.visualViewport?.addEventListener("scroll",syncAppViewport);
window.addEventListener("resize",syncAppViewport);
window.addEventListener("pageshow",syncAppViewport);
window.addEventListener("orientationchange",()=>{syncAppViewport();setTimeout(syncAppViewport,220)});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState!=="hidden")syncAppViewport()});


// Check installed PWA updates on launch, resume, reconnect and periodically.
let offlinePdfStatus="";
async function downloadOfflinePdfs(){if(!navigator.serviceWorker?.controller){offlinePdfStatus="Open the app once while connected, then try again.";render();return}if(offlinePdfStatus.startsWith("Downloading"))return;offlinePdfStatus="Downloading PDFs…";render();const channel=new MessageChannel();let timer=setTimeout(()=>{offlinePdfStatus="Download interrupted. Try again on Wi-Fi.";if(view==="settings")render();channel.port1.close()},240000);channel.port1.onmessage=({data})=>{if(data?.type!=="PDF_PROGRESS")return;offlinePdfStatus=data.done?`${data.saved} / ${data.total} PDFs available offline${data.saved===data.total?".":". Retry to download the rest."}`:`Downloading PDFs… ${data.saved} / ${data.total}`;if(view==="settings")render();if(data.done){clearTimeout(timer);channel.port1.close()}};navigator.serviceWorker.controller.postMessage({type:"CACHE_PDFS"},[channel.port2])}
const APP_VERSION="3.5.23";
let updateRegistration=null, lastUpdateCheck=0, updateBusy=false, reloadPending=false, hadController=!!navigator.serviceWorker?.controller, updateTimer=null;
let updateStatus="Automatic checks are enabled.",updateRecovery=false,observedWorker=null,updateRetryTimer=null,updateInitializing=false,updateListenerAdded=false;
function setUpdateStatus(message,recovery=false){
  updateStatus=message;updateRecovery=recovery;
  const status=document.getElementById("update-status");if(status)status.textContent=message;
  const link=document.getElementById("update-recovery");if(link)link.hidden=!recovery;
}
function updateSettingsCard(){
  const status=para(updateStatus,"muted");status.id="update-status";status.setAttribute("role","status");
  const recovery=el("a","button full","Reconnect & update");recovery.id="update-recovery";recovery.href="./update.html";recovery.hidden=!updateRecovery;
  return card(el("h3","","App updates"),para("The app checks for updates when you open it, return to it or reconnect. Your saved progress is preserved.","muted"),
    status,btn("Check for updates",()=>checkAppUpdate(true),"full"),recovery);
}
function updateUnsafe(){return Boolean(searchDialog)||busy||["practice","reader","blanks","review","interactive"].includes(view)}
function applyPendingUpdate(){
  if(!reloadPending||document.visibilityState==="hidden"||updateUnsafe())return;
  reloadPending=false;location.reload();
}
function offerUpdate(){
  reloadPending=true;setUpdateStatus("New version ready.");
  if(document.visibilityState==="hidden")return;
  if(updateUnsafe()){
    let n=document.getElementById("update-notice");
    if(!n){n=el("div","update-notice");n.id="update-notice";n.setAttribute("role","status");n.append(el("span","","New version ready"),btn("Update now",()=>location.reload(),"primary"));document.body.append(n)}
  }else applyPendingUpdate();
}
function askWorkerVersion(worker,timeout=1400){
  if(!worker||typeof MessageChannel==="undefined")return Promise.resolve(null);
  return new Promise(resolve=>{
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();resolve(null)},timeout);
    channel.port1.onmessage=({data})=>{clearTimeout(timer);channel.port1.close();resolve(typeof data?.version==="string"?data.version:null)};
    try{worker.postMessage({type:"GET_VERSION"},[channel.port2])}catch(e){clearTimeout(timer);channel.port1.close();resolve(null)}
  });
}
async function checkController(changed=false){
  const controller=navigator.serviceWorker?.controller;
  if(!controller)return;
  const version=await askWorkerVersion(controller);
  if(controller!==navigator.serviceWorker?.controller)return;
  if(version&&version!==APP_VERSION){offerUpdate();return}
  // Older worker versions cannot respond, but a changed controller still means
  // an update was installed. Do not reload when control is obtained initially.
  if(changed&&!version&&hadController)offerUpdate();
  hadController=true;
}
function watchInstalling(worker){
  if(!worker||observedWorker===worker)return;
  observedWorker=worker;
  const state=()=>{
    if(worker.state==="installing")setUpdateStatus("Downloading the update…");
    if(worker.state==="installed"){setUpdateStatus("Update downloaded. Finishing installation…");try{worker.postMessage({type:"SKIP_WAITING"})}catch(e){}}
    if(worker.state==="activated")checkController();
    if(worker.state==="redundant"&&worker!==updateRegistration?.active)setUpdateStatus("Update could not finish. The saved version still works. Try again when connected.",true);
  };
  worker.addEventListener("statechange",state);state();
}
async function serverVersion(){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{
    const response=await fetch("./version.json?check="+Date.now(),{cache:"no-store",credentials:"same-origin",redirect:"manual",signal:controller.signal});
    if(response.type==="opaqueredirect"||response.redirected||[401,403].includes(response.status)||/text\/html/i.test(response.headers.get("content-type")||""))throw Error("auth");
    if(!response.ok)throw Error("network");
    const data=await response.json();
    if(!/^\d+\.\d+\.\d+$/.test(data.version))throw Error("version");
    return data.version;
  }finally{clearTimeout(timer)}
}
async function checkAppUpdate(force=false){
  if(!updateRegistration){if(force)await initUpdates();return}
  if(updateBusy||(!force&&Date.now()-lastUpdateCheck<15000))return;
  lastUpdateCheck=Date.now();updateBusy=true;
  try{
    if(force)setUpdateStatus("Checking for updates…");
    await checkController();if(reloadPending)return;
    // Check and update independently: a metadata error must not prevent
    // Safari's native worker update algorithm from running.
    const metadata=serverVersion().then(version=>({version}),error=>({error}));
    let workerError=null;
    try{await updateRegistration.update()}catch(e){workerError=e}
    watchInstalling(updateRegistration.installing);
    if(updateRegistration.waiting){watchInstalling(updateRegistration.waiting);updateRegistration.waiting.postMessage({type:"SKIP_WAITING"})}
    const result=await metadata;
    if(reloadPending)return;
    await checkController();if(reloadPending)return;
    if(updateRegistration.installing||updateRegistration.waiting){setUpdateStatus("Downloading or installing the update…");return}
    if(result.error?.message==="auth"){setUpdateStatus("Sign-in may have expired. Reconnect to check for updates. Your offline lessons still work.",true);return}
    if(workerError||result.error){setUpdateStatus("Could not check for updates. The saved version still works; retry when connected.",true);return}
    if(result.version===APP_VERSION){setUpdateStatus("App is up to date · v"+APP_VERSION);return}
    setUpdateStatus("Version "+result.version+" is available. Retrying the download…",true);
    clearTimeout(updateRetryTimer);updateRetryTimer=setTimeout(()=>{if(document.visibilityState!=="hidden")checkAppUpdate(true)},20000);
  }finally{updateBusy=false}
}
async function initUpdates(){
  if(!navigator.serviceWorker||updateInitializing||updateRegistration)return;
  updateInitializing=true;
  if(!updateListenerAdded){navigator.serviceWorker.addEventListener("controllerchange",()=>checkController(true));updateListenerAdded=true}
  try{
    updateRegistration=await navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"});
    updateRegistration.addEventListener("updatefound",()=>watchInstalling(updateRegistration.installing));
    watchInstalling(updateRegistration.installing);
    document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){if(reloadPending)offerUpdate();else checkAppUpdate(true)}});
    for(const name of ["pageshow","focus","online"])window.addEventListener(name,()=>checkAppUpdate(true));
    updateTimer=setInterval(()=>{if(document.visibilityState!=="hidden")checkAppUpdate()},30000);
    checkAppUpdate(true);
  }catch(e){setUpdateStatus("Automatic update could not start. Reconnect and try again.",true)}finally{updateInitializing=false}
}

// Show the device's existing lesson library before doing any network work.
const LESSON_PACK_VERSION="3.3.67";
let lessonSyncBusy=false;
function bounded(promise,ms){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Local storage timed out")),ms)})]).finally(()=>clearTimeout(timer))}
async function syncLessons(force=false){
  if(lessonSyncBusy||(!force&&lessons.length&&load("nb.lessonPackVersion","")===LESSON_PACK_VERSION))return;
  lessonSyncBusy=true;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),25000);
  try{
    const response=await fetch("./lessons.json",{signal:controller.signal,cache:"default"});
    if(!response.ok||response.redirected)throw Error("Lesson download failed");
    const pack=resolveLessonPack(await response.json());
    const merged=pack.map(l=>{const existing=findLesson(l.id);return existing?.pdf?{...l,pdf:existing.pdf,pages:existing.pages||[]}:l});
    const previouslyEmpty=!lessons.length;
    // Keep custom imported lessons as well as the built-in lessons.
    const combined=new Map(lessons.map(l=>[l.id,l]));
    for(const l of merged)combined.set(l.id,l);
    lessons=[...combined.values()].sort((a,b)=>a.id-b.id);
    searchRefresh?.();
    if(prefs.scope!=="all"&&!findLesson(prefs.scope))prefs.scope="all";
    if(previouslyEmpty){notice="";resetDeck();render()}
    else if(view==="lessons"&&!busy)render();
    if(db){try{await bounded(writeDB(merged),5000);save("nb.lessonPackVersion",LESSON_PACK_VERSION)}catch(e){/* Study remains available in memory and from the offline app cache. */}}
  }catch(e){
    if(!lessons.length){notice="Lessons could not be downloaded. Connect once to Wi-Fi or mobile data, then tap Retry.";render()}
  }finally{clearTimeout(timer);lessonSyncBusy=false}
}
(async()=>{
  try{db=await bounded(openDB(),3500);lessons=(await bounded(readDB(),3500)).map(correctLessonGlossary)}catch(e){/* The bundled lesson cache can still be used. */}
  if(prefs.scope!=="all"&&lessons.length&&!findLesson(prefs.scope))prefs.scope="all";
  if(lessons.length){resetDeck();render()}
  else {main.replaceChildren(para("Preparing your lessons…"));main.append(btn("Retry",()=>syncLessons(true),"primary full"))}
  // Neither checking for updates nor warming the service worker blocks studying.
  initUpdates();
  syncLessons();
  window.addEventListener("online",()=>syncLessons());
})();
})();

