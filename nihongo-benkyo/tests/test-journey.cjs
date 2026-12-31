const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),base=path.resolve(__dirname,'..');
const pack=JSON.parse(fs.readFileSync(path.join(base,'lessons.json'),'utf8'));
const local=new Map([['benkyo-pro:nb.known',JSON.stringify({'word:こんにちは':true})],['nb.known',JSON.stringify({'word:original':true})],['benkyo-pro:nb.interactiveStats',JSON.stringify({'2026-12-01':{answered:3,correct:2}})]]);
function runtime(){
let app={innerHTML:'',events:{},addEventListener(k,f){this.events[k]=f}},input={addEventListener(){}},document={querySelector:s=>s==='#app'?app:s==='#import'?input:null,body:{style:{}},addEventListener(){}};
let ctxt={__BENKYO_TEST__:true,document,localStorage:{getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)},scrollTo(){},navigator:{},window:{},console,Math,Date,URL,Blob,setTimeout,clearTimeout};
vm.createContext(ctxt);vm.runInContext(fs.readFileSync(path.join(base,'app.js'),'utf8'),ctxt);let api=ctxt.__BENKYO_TEST_API__;api.setup(pack);return {api,app};
}
let {api,app}=runtime();
assert.equal(api.lessons.length,20);assert.equal(api.lessons.reduce((n,l)=>n+l.exercises.length,0),287);assert(api.state.known['word:こんにちは']);assert.equal(api.state.xp,22);assert(!api.words.some(w=>['word-0115','word-0116','word-0117','word-0118'].includes(w.id)));
let rounds=0,questions=0;
for(let l of api.lessons)for(let stage of api.stageInfo){for(let repeat=0;repeat<3;repeat++){let qs=api.makeRound(l,stage.id);assert.equal(qs.length,stage.id==='master'?8:5);for(let q of qs){assert(q.answer&&q.title&&q.key);if(q.type==='build'){assert.equal(q.tokens.length,q.correct.length);assert.equal(new Set(q.tokens.map(t=>t.id)).size,q.correct.length)}else{assert(q.options.length>=2,q.id+' has too few options');assert.equal(q.options.filter(o=>o.correct).length,1);assert.equal(new Set(q.options.map(o=>o.text.toLowerCase().trim())).size,q.options.length)}questions++}rounds++}}
console.log('PASS: '+rounds+' rounds / '+questions+' randomized questions across 20 lessons, unique options and valid tile answers.');
for(let l of api.lessons){api.state.lesson=l.id;for(let view of ['journey','practice','library','progress']){api.go(view);assert(app.innerHTML.includes('Benkyo'));assert(app.innerHTML.length>400)}}
let startXP=api.state.xp;api.start(5,'build');for(let i=0;i<5;i++){let q=api.current();if(q.type==='build')api.state.session.tray=[...q.correct];else api.state.session.choice=q.options.findIndex(o=>o.correct);api.answer();assert(api.state.session.correct);let xp=api.state.xp;api.answer();assert.equal(api.state.xp,xp);api.advance()}
assert.equal(api.view,'finish');assert.equal(api.state.xp,startXP+50);assert(api.state.stages['5:build'].passed);console.log('PASS: completed round, XP awarded once, stage unlocked, clear results.');
api.start(5,'meaning');let q=api.current();api.state.session.choice=q.options.findIndex(o=>!o.correct);api.answer();assert(!api.state.session.correct);assert(api.state.review[q.id]);let persisted=api.state.session.index;
let next=runtime();api=next.api;app=next.app;assert.equal(api.state.session.index,persisted);assert(api.state.session.checked);assert(api.state.review[q.id]);assert.equal(JSON.parse(local.get('nb.known'))['word:original'],true);console.log('PASS: wrong answer stored for review; reload restores session; original app storage unchanged.');
let verb=api.sentenceVerbForms('行きました','ikimashita','verb');assert.equal(verb.length,4);assert(verb.some(x=>x.jp==='行きませんでした'));let adj=api.sentenceAdjectiveForms('おいしくなかった','oishikunakatta','adj');assert.equal(adj.length,4);assert(adj.some(x=>x.plainJp==='おいしい'));
api.importProgress({format:'nihongo-progress-v1',known:{'word:imported':true}});assert(api.state.known['word:imported']);assert(api.state.known['word:こんにちは']);console.log('PASS: preserved old known vocabulary, import, verb and adjective forms.');
